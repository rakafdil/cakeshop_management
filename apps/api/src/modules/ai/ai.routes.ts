import { Hono } from "hono";
import { z } from "zod";
import { env } from "../../config/env";
import { ApiError } from "../../lib/errors";
import { zValid } from "../../lib/validators";
import { authenticate, type AppEnv } from "../../middleware/auth";
import { rateLimit } from "../../middleware/rate-limit";
import {
  EstimatePriceDataSchema,
  EstimatePriceInputSchema,
  type EstimatePriceInput,
} from "@bakery/shared-schemas";

export const aiRoutes = new Hono<AppEnv>();
aiRoutes.use("*", authenticate);
aiRoutes.use("*", rateLimit({ max: 10, windowMs: 15 * 60_000 }));

const SOURCE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "url"],
  properties: {
    title: { type: "string" },
    url: { type: "string" },
  },
} as const;

const INGREDIENT_JSON_SCHEMA = {
  name: "ingredient_price_estimate",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "type",
      "name",
      "suggestedPriceTotal",
      "suggestedPriceQty",
      "suggestedUomSymbol",
      "currency",
      "confidence",
      "sources",
      "note",
      "searchProvider",
    ],
    properties: {
      type: { type: "string", enum: ["ingredient"] },
      name: { type: "string" },
      suggestedPriceTotal: { type: "string", pattern: "^\\d+(\\.\\d+)?$" },
      suggestedPriceQty: { type: "string", pattern: "^\\d+(\\.\\d+)?$" },
      suggestedUomSymbol: { type: "string" },
      currency: { type: "string", enum: ["IDR"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      sources: { type: "array", items: SOURCE_SCHEMA },
      note: { type: "string" },
      searchProvider: { type: "string", enum: ["tavily", "groq-browser"] },
    },
  },
} as const;

const TOOL_JSON_SCHEMA = {
  name: "tool_price_estimate",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "type",
      "name",
      "suggestedPurchaseCost",
      "suggestedUsefulLife",
      "currency",
      "confidence",
      "sources",
      "note",
      "searchProvider",
    ],
    properties: {
      type: { type: "string", enum: ["tool"] },
      name: { type: "string" },
      suggestedPurchaseCost: { type: "string", pattern: "^\\d+(\\.\\d+)?$" },
      suggestedUsefulLife: { type: "integer", minimum: 1 },
      currency: { type: "string", enum: ["IDR"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      sources: { type: "array", items: SOURCE_SCHEMA },
      note: { type: "string" },
      searchProvider: { type: "string", enum: ["tavily", "groq-browser"] },
    },
  },
} as const;

type SearchResult = { title: string; url: string; content: string };

class TavilyQuotaError extends Error {}
class TavilyUnavailableError extends Error {}

async function searchTavily(query: string): Promise<SearchResult[]> {
  if (!env.TAVILY_API_KEY) throw new TavilyUnavailableError("TAVILY_API_KEY tidak dikonfigurasi");

  const doFetch = async () => {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.TAVILY_API_KEY}`,
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 5,
        include_answer: false,
        include_raw_content: false,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    return res;
  };

  let res = await doFetch();
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 700));
    res = await doFetch();
  }
  if (res.status === 432 || res.status === 433) {
    throw new TavilyQuotaError(`Tavily quota exhausted (${res.status})`);
  }
  if (res.status === 429) {
    throw new TavilyUnavailableError(`Tavily rate limited (${res.status})`);
  }
  if (!res.ok) {
    throw new TavilyUnavailableError(`Tavily error (${res.status})`);
  }

  const json = (await res.json()) as { results?: Array<{ title?: string; url?: string; content?: string }> };
  return (json.results ?? [])
    .filter((r) => r.url && r.title)
    .map((r) => ({ title: String(r.title), url: String(r.url), content: String(r.content ?? "") }));
}

async function groqChat(body: Record<string, unknown>) {
  if (!env.GROQ_API_KEY) {
    throw new ApiError(503, "AI_NOT_CONFIGURED", "GROQ_API_KEY belum dikonfigurasi");
  }
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.GROQ_API_KEY}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiError(502, "AI_UPSTREAM_ERROR", `Groq error (${res.status}): ${text.slice(0, 200)}`);
  }
  return res.json() as Promise<any>;
}

function buildPrompt(
  input: EstimatePriceInput,
  searchResults: SearchResult[],
  provider: "tavily" | "groq-browser",
  extraEvidence = "",
) {
  const evidenceParts = searchResults
    .filter((r) => r.url && r.url !== "https://example.invalid")
    .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.content}`);
  if (extraEvidence.trim()) evidenceParts.push(`Catatan pencarian:\n${extraEvidence.trim()}`);
  const evidence = evidenceParts.length ? evidenceParts.join("\n\n") : "TIDAK ADA HASIL PENCARIAN.";

  const common = `Kamu adalah asisten estimasi harga untuk toko kue UMKM di Indonesia.
Lokasi utama: Kab. Pasuruan, Bangil, Jawa Timur dan sekitarnya. Prioritaskan harga dari toko/marketplace/retailer yang relevan dengan wilayah ini (Pasuruan, Bangil, Sidoarjo, Malang, Surabaya, Jawa Timur). Jika tidak ada bukti lokal, gunakan harga Indonesia yang paling relevan dan catat keterbatasannya di note.
Tugas: estimasi harga berdasarkan bukti pencarian. Jangan mengarang harga, spesifikasi, atau URL sumber.
Jika bukti tidak cukup, tetap kembalikan JSON valid dengan confidence "low", sources seminimal mungkin yang benar-benar relevan, nilai numerik konservatif "0" bila benar-benar tidak ada bukti, dan jelaskan di note bahwa data tidak cukup.
Gunakan IDR. Sumber harus URL asli dari hasil pencarian, jangan buat URL baru.
searchProvider harus "${provider}".`;

  if (input.type === "ingredient") {
    return `${common}

Jenis: ingredient/bahan baku.
Nama: ${input.name}
UOM diminta: ${input.uomSymbol ?? "(tidak disebutkan)"}

Aturan ingredient:
- Identifikasi merek dan ukuran kemasan.
- Bedakan harga kemasan vs harga satuan.
- Normalisasi harga dan kuantitas sesuai kemasan aktual.
- Pertimbangkan UOM yang diminta.
- suggestedPriceTotal = harga untuk suggestedPriceQty + suggestedUomSymbol.
- Semua nilai uang/qty harus string desimal non-negatif (contoh "40000", "227").

Bukti pencarian:
${evidence}`;
  }

  return `${common}

Jenis: tool/alat.
Nama: ${input.name}

Aturan tool:
- Prioritaskan kecocokan produk yang tepat.
- Bedakan produk baru dan bekas (prioritaskan baru bila ada).
- Estimasi purchase cost dari listing aktual.
- Jangan mengarang usefulLife tanpa bukti cukup; jika tidak ada bukti, gunakan 1 dan confidence low dengan catatan jelas.
- suggestedPurchaseCost string desimal non-negatif.
- suggestedUsefulLife integer > 0.

Bukti pencarian:
${evidence}`;
}

function toDecimalString(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return String(value);
  if (typeof value === "string") {
    const cleaned = value.replace(/[^\d.,-]/g, "").replace(/\.(?=.*\.)/g, "").replace(",", ".");
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (Number.isFinite(n) && n >= 0) return String(n);
  }
  return null;
}

function normalizeAiEstimate(raw: unknown, input: EstimatePriceInput, provider: "tavily" | "groq-browser") {
  if (!raw || typeof raw !== "object") return raw;
  const obj = raw as Record<string, unknown>;
  const sources = Array.isArray(obj.sources)
    ? obj.sources
        .filter((s) => s && typeof s === "object")
        .map((s) => {
          const so = s as Record<string, unknown>;
          const url = typeof so.url === "string" ? so.url.trim() : "";
          const title = typeof so.title === "string" ? so.title.trim() : "";
          return { title: title || url, url };
        })
        .filter((s) => /^https?:\/\//.test(s.url))
        .slice(0, 8)
    : [];

  const base = {
    type: input.type,
    name: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : input.name,
    currency: "IDR" as const,
    confidence: obj.confidence === "high" || obj.confidence === "medium" || obj.confidence === "low" ? obj.confidence : "low",
    sources,
    note: typeof obj.note === "string" && obj.note.trim() ? obj.note.trim() : "Data estimasi tidak cukup.",
    searchProvider: provider,
  };

  if (input.type === "ingredient") {
    return {
      ...base,
      type: "ingredient" as const,
      suggestedPriceTotal: toDecimalString(obj.suggestedPriceTotal) ?? "0",
      suggestedPriceQty: toDecimalString(obj.suggestedPriceQty) ?? "1",
      suggestedUomSymbol:
        typeof obj.suggestedUomSymbol === "string" && obj.suggestedUomSymbol.trim()
          ? obj.suggestedUomSymbol.trim()
          : (input.uomSymbol?.trim() || "pcs"),
    };
  }

  const useful = typeof obj.suggestedUsefulLife === "number"
    ? Math.max(1, Math.round(obj.suggestedUsefulLife))
    : typeof obj.suggestedUsefulLife === "string" && Number.isFinite(Number(obj.suggestedUsefulLife))
      ? Math.max(1, Math.round(Number(obj.suggestedUsefulLife)))
      : 1;

  return {
    ...base,
    type: "tool" as const,
    suggestedPurchaseCost: toDecimalString(obj.suggestedPurchaseCost) ?? "0",
    suggestedUsefulLife: useful,
  };
}

async function estimateWithStructuredOutput(
  input: EstimatePriceInput,
  searchResults: SearchResult[],
  provider: "tavily" | "groq-browser",
  extraEvidence = "",
) {
  const realSources = searchResults.filter((r) => r.url && r.url.startsWith("http") && r.title !== "__evidence__");
  const evidenceOnly = searchResults.filter((r) => r.title === "__evidence__").map((r) => r.content).join("\n");
  const schema = input.type === "ingredient" ? INGREDIENT_JSON_SCHEMA : TOOL_JSON_SCHEMA;
  const prompt = buildPrompt(input, realSources, provider, [extraEvidence, evidenceOnly].filter(Boolean).join("\n"));

  const completion = await groqChat({
    model: env.GROQ_MODEL,
    temperature: 0.2,
    messages: [
      { role: "system", content: "Kembalikan hanya JSON yang sesuai schema." },
      { role: "user", content: prompt },
    ],
    response_format: { type: "json_schema", json_schema: schema },
  });

  const content = completion?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new ApiError(502, "AI_BAD_RESPONSE", "Respons AI kosong");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new ApiError(502, "AI_BAD_RESPONSE", "Respons AI bukan JSON valid");
  }

  const normalized = normalizeAiEstimate(parsed, input, provider);
  const validated = EstimatePriceDataSchema.safeParse(normalized);
  if (!validated.success) {
    throw new ApiError(502, "AI_BAD_RESPONSE", "Respons AI tidak sesuai schema", validated.error.issues);
  }
  if (validated.data.type !== input.type) {
    throw new ApiError(502, "AI_BAD_RESPONSE", "Tipe respons AI tidak sesuai permintaan");
  }
  return validated.data;
}

async function searchWithGroqBrowser(input: EstimatePriceInput): Promise<SearchResult[]> {
  // Browser Search tool - no structured outputs in same request
  const query = input.type === "ingredient"
    ? `harga ${input.name} ${input.uomSymbol ?? ""} Pasuruan Bangil Jawa Timur marketplace kemasan`
    : `harga beli ${input.name} baru Pasuruan Bangil Jawa Timur alat dapur toko`;

  const completion = await groqChat({
    model: env.GROQ_MODEL,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content: "Gunakan browser_search untuk mencari harga produk di Indonesia. Kembalikan ringkasan temuan dengan URL sumber.",
      },
      {
        role: "user",
        content: `Cari harga aktual untuk: ${query}. Prioritaskan Kab. Pasuruan, Bangil, Jawa Timur dan sekitarnya; jika tidak ada, gunakan marketplace/retailer Indonesia terdekat. Sertakan nama produk, harga, ukuran kemasan/jumlah pakai, dan URL.`,
      },
    ],
    tools: [{ type: "browser_search" }],
    tool_choice: "auto",
  });

  const msg = completion?.choices?.[0]?.message;
  const text = typeof msg?.content === "string" ? msg.content : "";
  // Try to extract URLs from tool calls / annotations / content
  const urls = new Set<string>();
  const urlRegex = /https?:\/\/[^\s)\]"'>]+/g;
  for (const m of text.matchAll(urlRegex)) urls.add(m[0]);
  const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
  for (const tc of toolCalls) {
    const raw = JSON.stringify(tc);
    for (const m of raw.matchAll(urlRegex)) urls.add(m[0]);
  }
  // Groq browser search may include executed_tools/annotations in message; capture any URLs
  const rawMsg = JSON.stringify(msg ?? {});
  for (const m of rawMsg.matchAll(urlRegex)) urls.add(m[0]);

  const sources = Array.from(urls).slice(0, 5).map((url) => {
    let title = url;
    try { title = new URL(url).hostname; } catch {}
    return { title, url, content: text.slice(0, 500) };
  });

  if (sources.length === 0 && text.trim()) {
    // No verifiable URLs; pass text as evidence, no fabricated sources.
    return [{ title: "__evidence__", url: "", content: text.slice(0, 1500) }];
  }
  return sources;
}

aiRoutes.post("/estimate-price", zValid("json", EstimatePriceInputSchema), async (c) => {
  const input = (await c.req.json()) as EstimatePriceInput;

  if (!env.GROQ_API_KEY) {
    throw new ApiError(503, "AI_NOT_CONFIGURED", "GROQ_API_KEY belum dikonfigurasi");
  }

  const query = input.type === "ingredient"
    ? `${input.name} ${input.uomSymbol ?? ""} harga di Pasuruan Bangil Jawa Timur kemasan`
    : `${input.name} harga beli baru di Pasuruan Bangil Jawa Timur alat dapur`;

  let searchResults: SearchResult[] = [];
  let provider: "tavily" | "groq-browser" = "tavily";

  try {
    searchResults = await searchTavily(query);
  } catch (err) {
    const shouldFallback =
      err instanceof TavilyQuotaError ||
      err instanceof TavilyUnavailableError ||
      (err instanceof Error && err.name === "TimeoutError");
    if (!shouldFallback) throw err;
    provider = "groq-browser";
  }

  if (provider === "groq-browser") {
    try {
      searchResults = await searchWithGroqBrowser(input);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Groq Browser Search gagal";
      throw new ApiError(502, "AI_SEARCH_FAILED", `Pencarian harga gagal: ${msg}`);
    }
    const data = await estimateWithStructuredOutput(input, searchResults, "groq-browser");
    return c.json({ data });
  }

  // Tavily succeeded
  try {
    const data = await estimateWithStructuredOutput(input, searchResults, "tavily");
    return c.json({ data });
  } catch (err) {
    // If structured output fails, try to return meaningful error
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, "AI_ESTIMATE_FAILED", err instanceof Error ? err.message : "Estimasi harga gagal");
  }
});
