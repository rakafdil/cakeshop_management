import { eq, sql } from "drizzle-orm";
import { db } from "@bakery/database";
import { ingredient, ingredientPriceHistory, tool, uom } from "@bakery/database/schema";
import { badRequest } from "../../lib/errors";

type DbClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function normalizeMasterName(name: string): string {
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


const UOM_ALIASES: Record<string, { name: string; symbol: string; type: string }> = {
  gr: { name: "Gram", symbol: "gr", type: "weight" },
  gram: { name: "Gram", symbol: "gr", type: "weight" },
  g: { name: "Gram", symbol: "gr", type: "weight" },
  kg: { name: "Kilogram", symbol: "kg", type: "weight" },
  kilogram: { name: "Kilogram", symbol: "kg", type: "weight" },
  ml: { name: "Mililiter", symbol: "ml", type: "volume" },
  milliliter: { name: "Mililiter", symbol: "ml", type: "volume" },
  l: { name: "Liter", symbol: "l", type: "volume" },
  liter: { name: "Liter", symbol: "l", type: "volume" },
  sdm: { name: "Sendok Makan", symbol: "sdm", type: "volume" },
  "sendok makan": { name: "Sendok Makan", symbol: "sdm", type: "volume" },
  tbsp: { name: "Sendok Makan", symbol: "sdm", type: "volume" },
  sdt: { name: "Sendok Teh", symbol: "sdt", type: "volume" },
  "sendok teh": { name: "Sendok Teh", symbol: "sdt", type: "volume" },
  tsp: { name: "Sendok Teh", symbol: "sdt", type: "volume" },
  butir: { name: "Butir", symbol: "butir", type: "count" },
  pcs: { name: "Pcs", symbol: "pcs", type: "count" },
  buah: { name: "Buah", symbol: "buah", type: "count" },
  lembar: { name: "Lembar", symbol: "lbr", type: "count" },
  lbr: { name: "Lembar", symbol: "lbr", type: "count" },
  bungkus: { name: "Bungkus", symbol: "bks", type: "count" },
  bks: { name: "Bungkus", symbol: "bks", type: "count" },
  sachet: { name: "Sachet", symbol: "sachet", type: "count" },
  cup: { name: "Cup", symbol: "cup", type: "volume" },
};

function canonicalUom(input: string) {
  const key = input.trim().toLowerCase().replace(/\s+/g, " ");
  return UOM_ALIASES[key] ?? null;
}

async function findUomId(tx: DbClient, uomId?: string, uomSymbol?: string): Promise<string> {
  if (uomId) {
    const [row] = await tx.select({ id: uom.id }).from(uom).where(eq(uom.id, uomId)).limit(1);
    if (!row) throw badRequest(`UOM tidak ditemukan: ${uomId}`);
    return row.id;
  }
  const symbol = (uomSymbol ?? "").trim();
  if (!symbol) throw badRequest("uomId atau uomSymbol wajib diisi");
  const canonical = canonicalUom(symbol);
  const candidates = [symbol, canonical?.symbol, canonical?.name].filter(Boolean) as string[];
  for (const c of candidates) {
    const key = c.toLowerCase();
    const [bySymbol] = await tx
      .select({ id: uom.id })
      .from(uom)
      .where(sql`lower(trim(${uom.symbol})) = ${key}`)
      .limit(1);
    if (bySymbol) return bySymbol.id;
    const [byName] = await tx
      .select({ id: uom.id })
      .from(uom)
      .where(sql`lower(trim(${uom.name})) = ${key}`)
      .limit(1);
    if (byName) return byName.id;
  }

  if (canonical) {
    const [created] = await tx
      .insert(uom)
      .values({ name: canonical.name, symbol: canonical.symbol, type: canonical.type })
      .onConflictDoNothing()
      .returning({ id: uom.id });
    if (created) return created.id;
    const [existing] = await tx.select({ id: uom.id }).from(uom).where(sql`lower(trim(${uom.symbol})) = ${canonical.symbol.toLowerCase()}`).limit(1);
    if (existing) return existing.id;
  }

  // Fallback: create custom UOM as count type; symbol trimmed to 10 chars.
  const cleanSymbol = symbol.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().slice(0, 10) || "unit";
  const cleanName = symbol
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
    .slice(0, 50) || "Unit";
  const [createdCustom] = await tx
    .insert(uom)
    .values({ name: cleanName, symbol: cleanSymbol, type: "count" })
    .onConflictDoNothing()
    .returning({ id: uom.id });
  if (createdCustom) return createdCustom.id;
  const [existingCustom] = await tx.select({ id: uom.id }).from(uom).where(sql`lower(trim(${uom.symbol})) = ${cleanSymbol}`).limit(1);
  if (existingCustom) return existingCustom.id;
  throw badRequest(`Satuan "${symbol}" tidak ditemukan dan gagal dibuat.`);
}

export async function resolveRecipeIngredient(
  tx: DbClient,
  line: {
    ingredientId?: string | undefined;
    ingredientName?: string | undefined;
    quantity: string | number;
    uomId?: string | undefined;
    uomSymbol?: string | undefined;
    notes?: string | null | undefined;
    standardReferencePrice?: string | undefined;
  },
) {
  let ingredientId = line.ingredientId?.trim();
  const ingredientName = line.ingredientName?.trim();

  if (ingredientId) {
    const [existing] = await tx.select({ id: ingredient.id }).from(ingredient).where(eq(ingredient.id, ingredientId)).limit(1);
    if (!existing) throw badRequest(`Bahan tidak ditemukan: ${ingredientId}`);
  } else if (ingredientName) {
    const normalized = normalizeMasterName(ingredientName);
    const [existing] = await tx
      .select({ id: ingredient.id, purchaseUomId: ingredient.purchaseUomId })
      .from(ingredient)
      .where(sql`lower(trim(${ingredient.name})) = ${normalized}`)
      .limit(1);
    if (existing) {
      ingredientId = existing.id;
    } else {
      const purchaseUomId = await findUomId(tx, line.uomId, line.uomSymbol);
      const standardReferencePrice = line.standardReferencePrice ?? "0";
      const formattedName = formatDisplayName(ingredientName);
      const [created] = await tx
        .insert(ingredient)
        .values({
          name: formattedName,
          purchaseUomId,
          standardReferencePrice,
          currentStock: "0",
          minimumStock: "0",
          isActive: true,
        })
        .returning({ id: ingredient.id });
      if (!created) throw badRequest(`Gagal membuat bahan: ${formattedName}`);
      if (Number(standardReferencePrice) > 0) {
        await tx.insert(ingredientPriceHistory).values({
          ingredientId: created.id,
          price: standardReferencePrice,
          previousPrice: null,
          actualPurchasePrice: null,
          isDiscounted: false,
          priceType: "ESTIMATED",
        });
      }
      return {
        ingredientId: created.id,
        quantity: String(line.quantity),
        uomId: purchaseUomId,
        notes: line.notes ?? null,
      };
    }
  } else {
    throw badRequest("ingredientId atau ingredientName wajib diisi");
  }

  const uomId = await findUomId(tx, line.uomId, line.uomSymbol);
  return {
    ingredientId: ingredientId!,
    quantity: String(line.quantity),
    uomId,
    notes: line.notes ?? null,
  };
}

export async function resolveRecipeTool(
  tx: DbClient,
  line: {
    toolId?: string | undefined;
    toolName?: string | undefined;
    quantity?: number | undefined;
    purchaseCost?: string | undefined;
    usefulLife?: number | undefined;
  },
) {
  let toolId = line.toolId?.trim();
  const toolName = line.toolName?.trim();

  if (toolId) {
    const [existing] = await tx.select({ id: tool.id }).from(tool).where(eq(tool.id, toolId)).limit(1);
    if (!existing) throw badRequest(`Alat tidak ditemukan: ${toolId}`);
  } else if (toolName) {
    const normalized = normalizeMasterName(toolName);
    const [existing] = await tx
      .select({ id: tool.id })
      .from(tool)
      .where(sql`lower(trim(${tool.name})) = ${normalized}`)
      .limit(1);
    if (existing) {
      toolId = existing.id;
    } else {
      const purchaseCost = line.purchaseCost ?? "0";
      const usefulLife = Math.max(1, Math.round(line.usefulLife ?? 1));
      const formattedName = formatDisplayName(toolName);
      const [created] = await tx
        .insert(tool)
        .values({ name: formattedName, purchaseCost, usefulLife: String(usefulLife) })
        .returning({ id: tool.id });
      if (!created) throw badRequest(`Gagal membuat alat: ${formattedName}`);
      toolId = created.id;
    }
  } else {
    throw badRequest("toolId atau toolName wajib diisi");
  }

  return { toolId: toolId!, quantity: Math.max(1, Math.round(line.quantity ?? 1)) };
}
