import { and, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@bakery/database";
import { ingredient, tool, uom, uomConversion } from "@bakery/database/schema";
import { env } from "../../config/env";
import { ApiError } from "../../lib/errors";
import { estimatePrice, estimateUomConversion } from "./estimate-price.service";
import type { EstimatePriceData, ScanRecipeData, ScanRecipeIngredient, ScanRecipeTool } from "@bakery/shared-schemas";

const SCAN_JSON_SCHEMA = {
  type: "object",
  required: ["title", "estimatedLaborMinutes", "steps", "ingredients", "tools", "warnings"],
  properties: {
    title: { type: "string" },
    estimatedLaborMinutes: { type: "string" },
    steps: { type: "array", items: { type: "string" } },
    ingredients: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "quantity", "uomSymbol", "notes", "matchedIngredientId"],
        properties: {
          name: { type: "string" },
          quantity: { type: "string" },
          uomId: { type: "string" },
          uomSymbol: { type: "string" },
          notes: { type: "string" },
          matchedIngredientId: { type: "string" },
        },
      },
    },
    tools: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "quantity", "matchedToolId"],
        properties: {
          name: { type: "string" },
          quantity: { type: "integer" },
          matchedToolId: { type: "string" },
        },
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function formatDisplayName(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  if (!cleaned) return cleaned;
  return cleaned
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function cleanText(value: unknown, max = 200): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, max);
}

const UOM_CANON: Record<string, string> = {
  gr: "Gram", gram: "Gram", g: "Gram",
  kg: "Kilogram", kilogram: "Kilogram",
  ml: "Mililiter", milliliter: "Mililiter",
  l: "Liter", liter: "Liter",
  sdm: "Sendok Makan", "sendok makan": "Sendok Makan", tbsp: "Sendok Makan",
  sdt: "Sendok Teh", "sendok teh": "Sendok Teh", tsp: "Sendok Teh",
  butir: "Butir", pcs: "Pcs", buah: "Buah", lembar: "Lembar", lbr: "Lembar",
  bungkus: "Bungkus", bks: "Bungkus", sachet: "Sachet", cup: "Cup",
};

function normalizeUomSymbol(value: unknown): string | undefined {
  const s = cleanText(value, 30);
  if (!s) return undefined;
  const key = s.toLowerCase().replace(/\s+/g, " ");
  return UOM_CANON[key] ?? formatDisplayName(s);
}

function cleanQuantity(value: unknown): string | undefined {
  const s = cleanText(value, 40);
  if (!s) return undefined;
  const n = Number(s.replace(",", "."));
  if (Number.isFinite(n) && n > 0) return String(n);
  return s;
}

function cleanInt(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.max(1, Math.round(n));
}

async function geminiExtractRecipe(
  imageBytes: Uint8Array,
  mimeType: string,
  uomOptions: Array<{ id: string; name: string; symbol: string }>,
  ingredientOptions: Array<{ id: string; name: string }>,
  toolOptions: Array<{ id: string; name: string }>,
): Promise<any> {
  if (!env.GEMINI_API_KEY) {
    throw new ApiError(503, "AI_NOT_CONFIGURED", "GEMINI_API_KEY belum dikonfigurasi");
  }

  const base64 = Buffer.from(imageBytes).toString("base64");
  const uomRef = uomOptions
    .slice(0, 120)
    .map((u) => `- ${u.id} | ${u.name} | ${u.symbol}`)
    .join("\n");
  const ingRef = ingredientOptions
    .slice(0, 200)
    .map((i) => `- ${i.id} | ${i.name}`)
    .join("\n");
  const toolRef = toolOptions
    .slice(0, 150)
    .map((t) => `- ${t.id} | ${t.name}`)
    .join("\n");
  const prompt = `Kamu adalah asisten ekstraksi resep untuk toko kue UMKM di Indonesia.
Tugas: baca foto resep/catatan resep dan ekstrak data terstruktur.
Aturan:
- Jangan mengarang bahan, alat, jumlah, atau langkah yang tidak terlihat.
- Jika jumlah/UOM tidak jelas, isi string kosong "" untuk quantity/uomSymbol dan tambahkan warning.
- Normalisasi nama bahan/alat agar bersih dan konsisten (huruf biasa yang wajar, tanpa typo jelas, tanpa simbol aneh).
- Pisahkan quantity dan uomSymbol bila memungkinkan. Gunakan nama satuan yang jelas, jangan singkatan ambigu. Contoh: "200 gr tepung terigu" -> name="tepung terigu", quantity="200", uomSymbol="Gram".
- Untuk setiap ingredient, pilih uomId yang paling cocok dari daftar UOM tersedia. Jika tidak ada yang cocok, isi uomId dengan "" dan tetap isi uomSymbol yang jelas.
- Untuk setiap ingredient, cari kecocokan di daftar bahan master yang tersedia. Jika ada yang sama/mirip sangat jelas, isi matchedIngredientId dengan id-nya. Jika tidak ada, isi matchedIngredientId dengan "".
- Untuk setiap tool, cari kecocokan di daftar alat master yang tersedia. Jika ada yang sama/mirip sangat jelas, isi matchedToolId dengan id-nya. Jika tidak ada, isi matchedToolId dengan "".
- Jangan memaksakan match jika tidak yakin; lebih aman isi "".
- Langkah harus urut dan ringkas.
- tools adalah alat yang terlihat atau jelas disebut di resep/langkah.
- Kembalikan JSON saja.

Daftar UOM tersedia (id | name | symbol):
${uomRef || "- (tidak ada data UOM)"}

Daftar bahan master tersedia (id | name):
${ingRef || "- (tidak ada data bahan)"}

Daftar alat master tersedia (id | name):
${toolRef || "- (tidak ada data alat)"}`;

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
            responseSchema: SCAN_JSON_SCHEMA,
          },
        }),
        ...(env.AI_SCAN_TIMEOUT_MS > 0 ? { signal: AbortSignal.timeout(env.AI_SCAN_TIMEOUT_MS) } : {}),
      },
    );
  } catch (err) {
    if (env.AI_SCAN_TIMEOUT_MS > 0 && err instanceof Error && err.name === "TimeoutError") {
      throw new ApiError(504, "AI_UPSTREAM_ERROR", `Scan resep timeout setelah ${env.AI_SCAN_TIMEOUT_MS}ms`);
    }
    throw err;
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiError(502, "AI_UPSTREAM_ERROR", `Gemini error (${res.status}): ${text.slice(0, 200)}`);
  }

  const json = (await res.json()) as any;
  const text =
    json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => (typeof p?.text === "string" ? p.text : ""))
      .join("") ?? "";
  if (!text.trim()) throw new ApiError(502, "AI_BAD_RESPONSE", "Respons Gemini kosong");
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(502, "AI_BAD_RESPONSE", "Respons Gemini bukan JSON valid");
  }
}


async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const cur = idx++;
      out[cur] = await fn(items[cur]!);
    }
  });
  await Promise.all(workers);
  return out;
}

type EnrichCtx = {
  uomById: Map<string, { id: string; name: string; symbol: string }>;
  validIngredientIds: Map<string, { id: string; name: string; purchaseUomId: string }>;
  existingConversions: Set<string>; // `${ingredientId}:${fromUomId}:${toUomId}`
};

function normUomKey(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function hasExistingConversion(ctx: EnrichCtx, ingredientId: string | undefined, fromUomId: string | undefined, toUomId: string | undefined) {
  if (!ingredientId || !fromUomId || !toUomId) return false;
  return ctx.existingConversions.has(`${ingredientId}:${fromUomId}:${toUomId}`) || ctx.existingConversions.has(`${ingredientId}:${toUomId}:${fromUomId}`);
}

async function maybeEstimateConversion(
  item: ScanRecipeIngredient,
  purchaseUomSymbol: string | undefined,
  purchaseUomId: string | undefined,
  ctx: EnrichCtx,
  ingredientId: string | undefined,
): Promise<ScanRecipeIngredient["uomConversion"] | undefined> {
  const from = item.uomSymbol?.trim();
  const to = purchaseUomSymbol?.trim();
  if (!from || !to) return undefined;
  if (normUomKey(from) === normUomKey(to)) return undefined;
  const fromUomId = item.uomId;
  if (hasExistingConversion(ctx, ingredientId, fromUomId, purchaseUomId)) return undefined;
  try {
    const est = await estimateUomConversion({ ingredientName: item.name, fromUomSymbol: from, toUomSymbol: to });
    return {
      ...(fromUomId ? { fromUomId } : {}),
      fromUomSymbol: from,
      ...(purchaseUomId ? { toUomId: purchaseUomId } : {}),
      toUomSymbol: to,
      factor: est.factor,
      confidence: est.confidence,
      note: est.note,
    };
  } catch (err) {
    return {
      ...(fromUomId ? { fromUomId } : {}),
      fromUomSymbol: from,
      ...(purchaseUomId ? { toUomId: purchaseUomId } : {}),
      toUomSymbol: to,
      factor: "1",
      confidence: "low",
      note: err instanceof Error ? `Estimasi konversi gagal: ${err.message}` : "Estimasi konversi gagal",
    };
  }
}

async function enrichIngredient(item: ScanRecipeIngredient, ctx: EnrichCtx): Promise<ScanRecipeIngredient> {
  const existing = item.match?.status === "existing" && item.match.id ? ctx.validIngredientIds.get(item.match.id) : null;
  const ingredientId = existing?.id;
  const purchaseUomId = existing?.purchaseUomId;
  const purchaseUom = purchaseUomId ? ctx.uomById.get(purchaseUomId) : undefined;
  const purchaseUomSymbol = purchaseUom?.symbol ?? purchaseUom?.name;

  if (item.match?.status === "existing") {
    const uomConversion = item.uomConversion ?? (await maybeEstimateConversion(item, purchaseUomSymbol, purchaseUomId, ctx, ingredientId));
    return uomConversion ? { ...item, uomConversion } : item;
  }

  try {
    const estimate = await estimatePrice({
      type: "ingredient",
      name: item.name,
      ...(item.uomSymbol ? { uomSymbol: item.uomSymbol } : {}),
    });
    let enriched: ScanRecipeIngredient = { ...item, priceEstimate: estimate, confidence: item.confidence ?? estimate.confidence };
    const suggestedPurchaseUom = estimate.type === "ingredient" ? estimate.suggestedUomSymbol : undefined;
    const targetUomSymbol = purchaseUomSymbol ?? suggestedPurchaseUom;
    const targetUomId = purchaseUomId; // unknown for new ingredient; save resolver will map by symbol
    const uomConversion = await maybeEstimateConversion(enriched, targetUomSymbol, targetUomId, ctx, undefined);
    if (uomConversion) enriched = { ...enriched, uomConversion };
    return enriched;
  } catch (err) {
    const fallback: ScanRecipeIngredient = {
      ...item,
      confidence: item.confidence ?? "low",
      priceEstimate: {
        type: "ingredient",
        name: item.name,
        suggestedPriceTotal: "0",
        suggestedPriceQty: "1",
        suggestedUomSymbol: item.uomSymbol || "pcs",
        currency: "IDR",
        confidence: "low",
        sources: [],
        note: err instanceof Error ? `Estimasi harga gagal: ${err.message}` : "Estimasi harga gagal",
        searchProvider: "tavily",
      } as EstimatePriceData,
    };
    const uomConversion = await maybeEstimateConversion(fallback, purchaseUomSymbol, purchaseUomId, ctx, undefined);
    return uomConversion ? { ...fallback, uomConversion } : fallback;
  }
}

async function enrichTool(item: ScanRecipeTool): Promise<ScanRecipeTool> {
  if (item.match?.status === "existing") return item;
  try {
    const estimate = await estimatePrice({ type: "tool", name: item.name });
    return { ...item, priceEstimate: estimate, confidence: item.confidence ?? estimate.confidence };
  } catch (err) {
    return {
      ...item,
      confidence: item.confidence ?? "low",
      priceEstimate: {
        type: "tool",
        name: item.name,
        suggestedPurchaseCost: "0",
        suggestedUsefulLife: 1,
        currency: "IDR",
        confidence: "low",
        sources: [],
        note: err instanceof Error ? `Estimasi alat gagal: ${err.message}` : "Estimasi alat gagal",
        searchProvider: "tavily",
      } as EstimatePriceData,
    };
  }
}

export async function scanRecipeFromImage(file: File): Promise<ScanRecipeData> {
  const mime = file.type || "image/jpeg";
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]);
  if (!allowed.has(mime)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Format gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.");
  }
  if (file.size <= 0 || file.size > env.AI_SCAN_MAX_FILE_BYTES) {
    throw new ApiError(400, "VALIDATION_ERROR", `Ukuran gambar maksimal ${Math.round(env.AI_SCAN_MAX_FILE_BYTES / 1024 / 1024)} MB`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const [uomRows, ingredientRows, toolRows] = await Promise.all([
    db.select({ id: uom.id, name: uom.name, symbol: uom.symbol }).from(uom),
    db.select({ id: ingredient.id, name: ingredient.name, purchaseUomId: ingredient.purchaseUomId }).from(ingredient),
    db.select({ id: tool.id, name: tool.name }).from(tool),
  ]);
  const validUomIds = new Set(uomRows.map((u) => u.id));
  const uomById = new Map(uomRows.map((u) => [u.id, u]));
  const validIngredientIds = new Map(ingredientRows.map((i) => [i.id, i]));
  const validToolIds = new Map(toolRows.map((t) => [t.id, t]));
  const ingredientByNorm = new Map(ingredientRows.map((i) => [normalizeName(i.name), i]));
  const toolByNorm = new Map(toolRows.map((t) => [normalizeName(t.name), t]));
  const raw = await geminiExtractRecipe(bytes, mime, uomRows, ingredientRows, toolRows);

  const warnings: string[] = Array.isArray(raw?.warnings)
    ? raw.warnings.map((w: unknown) => cleanText(w, 300)).filter(Boolean)
    : [];

  const steps = Array.isArray(raw?.steps)
    ? raw.steps.map((s: unknown) => cleanText(s, 500)).filter(Boolean)
    : [];

  const ingredientsRaw = Array.isArray(raw?.ingredients) ? raw.ingredients : [];
  const toolsRaw = Array.isArray(raw?.tools) ? raw.tools : [];

  const ingredients: ScanRecipeIngredient[] = ingredientsRaw
    .map((i: any) => {
      const rawName = cleanText(i?.name, 200);
      if (!rawName) return null;
      const normalized = normalizeName(rawName);
      const name = formatDisplayName(rawName);
      const quantity = cleanQuantity(i?.quantity);
      const uomSymbol = normalizeUomSymbol(i?.uomSymbol);
      const notes = cleanText(i?.notes, 300) || undefined;
      const rawUomId = cleanText(i?.uomId, 80);
      const uomId = rawUomId && validUomIds.has(rawUomId) ? rawUomId : undefined;
      const rawMatchedId = cleanText(i?.matchedIngredientId, 80);
      const aiMatched = rawMatchedId && validIngredientIds.has(rawMatchedId) ? validIngredientIds.get(rawMatchedId) : null;
      const fallbackMatched = aiMatched ? null : ingredientByNorm.get(normalized) ?? null;
      const matched = aiMatched ?? fallbackMatched;
      if (!quantity || (!uomSymbol && !uomId)) warnings.push(`Cek jumlah/satuan untuk bahan: ${name}`);
      return {
        name: matched ? matched.name : name,
        ...(quantity ? { quantity } : {}),
        ...(uomId ? { uomId } : {}),
        ...(uomSymbol ? { uomSymbol } : {}),
        ...(notes ? { notes } : {}),
        match: matched
          ? { status: "existing" as const, id: matched.id, name: matched.name, normalizedName: normalizeName(matched.name) }
          : { status: "new" as const, name, normalizedName: normalized },
      };
    })
    .filter(Boolean) as ScanRecipeIngredient[];

  const tools: ScanRecipeTool[] = toolsRaw
    .map((t: any) => {
      const rawName = cleanText(t?.name, 200);
      if (!rawName) return null;
      const normalized = normalizeName(rawName);
      const name = formatDisplayName(rawName);
      const quantity = cleanInt(t?.quantity);
      const rawMatchedId = cleanText(t?.matchedToolId, 80);
      const aiMatched = rawMatchedId && validToolIds.has(rawMatchedId) ? validToolIds.get(rawMatchedId) : null;
      const fallbackMatched = aiMatched ? null : toolByNorm.get(normalized) ?? null;
      const matched = aiMatched ?? fallbackMatched;
      return {
        name: matched ? matched.name : name,
        ...(quantity ? { quantity } : {}),
        match: matched
          ? { status: "existing" as const, id: matched.id, name: matched.name, normalizedName: normalizeName(matched.name) }
          : { status: "new" as const, name, normalizedName: normalized },
      };
    })
    .filter(Boolean) as ScanRecipeTool[];

  const matchedIngredientIds = ingredients
    .map((i) => i.match?.status === "existing" ? i.match.id : undefined)
    .filter((v): v is string => Boolean(v));
  const existingConversionRows = matchedIngredientIds.length
    ? await db
        .select({ ingredientId: uomConversion.ingredientId, fromUomId: uomConversion.fromUomId, toUomId: uomConversion.toUomId })
        .from(uomConversion)
        .where(inArray(uomConversion.ingredientId, matchedIngredientIds))
    : [];
  const existingConversions = new Set(
    existingConversionRows
      .filter((r) => r.ingredientId)
      .map((r) => `${r.ingredientId}:${r.fromUomId}:${r.toUomId}`),
  );

  const enrichCtx: EnrichCtx = { uomById, validIngredientIds, existingConversions };
  const [enrichedIngredients, enrichedTools] = await Promise.all([
    mapWithConcurrency(ingredients.slice(0, 15), 2, (item) => enrichIngredient(item, enrichCtx)),
    mapWithConcurrency(tools.slice(0, 10), 2, enrichTool),
  ]);

  const finalIngredients = [...enrichedIngredients, ...ingredients.slice(15)];
  const finalTools = [...enrichedTools, ...tools.slice(10)];
  if (ingredients.length > 15) warnings.push("Hanya 15 bahan pertama yang diestimasi otomatis.");
  if (tools.length > 10) warnings.push("Hanya 10 alat pertama yang diestimasi otomatis.");

  return {
    title: cleanText(raw?.title, 200) || undefined,
    estimatedLaborMinutes: cleanQuantity(raw?.estimatedLaborMinutes),
    steps,
    ingredients: finalIngredients,
    tools: finalTools,
    warnings: [...new Set(warnings)],
    model: env.GEMINI_MODEL,
  };
}
