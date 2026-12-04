import type { Db, OrderStatus, StockTransactionType } from "./types";

export const uid = (p = "id") => `${p}-${Math.random().toString(36).slice(2, 9)}`;
export const nowIso = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);

/** Convert a quantity between units using uom_conversion (either direction).
 *  Prefers ingredient-specific conversion, falls back to global (ingredientId null). */
export function convert(
  db: Db,
  qty: number,
  fromUomId: string,
  toUomId: string,
  ingredientId?: string | null,
): number {
  if (fromUomId === toUomId) return qty;

  const matches = (c: { ingredientId: string | null; fromUomId: string; toUomId: string }) => {
    if (c.fromUomId === fromUomId && c.toUomId === toUomId) return "direct" as const;
    if (c.fromUomId === toUomId && c.toUomId === fromUomId) return "inverse" as const;
    return null;
  };

  const resolve = (scopeIngredientId: string | null) => {
    for (const c of db.uomConversion) {
      if ((c.ingredientId ?? null) !== scopeIngredientId) continue;
      const dir = matches(c);
      if (dir === "direct") return qty * c.conversionFactor;
      if (dir === "inverse") return qty / c.conversionFactor;
    }
    return undefined;
  };

  if (ingredientId) {
    const specific = resolve(ingredientId);
    if (specific !== undefined) return specific;
  }

  const global = resolve(null);
  if (global !== undefined) return global;

  throw new Error(`Tidak ada konversi ${fromUomId} → ${toUomId}`);
}

export function latestPrice(db: Db, ingredientId: string) {
  const h = db.ingredientPriceHistory.filter((p) => p.ingredientId === ingredientId).sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  return h[0]?.price ?? 0;
}

export function currentLaborRate(db: Db) {
  return [...db.laborRate].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0]?.ratePerHour ?? 0;
}

export const complexityMultiplier = (difficulty: number) => 1 + (difficulty - 1) * 0.1;

export type HppBreakdown = {
  lines: { id: string; ingredientId: string; quantity: number; uomId: string; notes: string | null; cost: number }[];
  materialCost: number;
  laborCost: number;
  toolDepreciation: number;
  complexityMultiplier: number;
  riskBuffer: number;
  hpp: number;
};

/**
 * Pure HPP calculation from raw inputs (works for both saved recipes and draft state).
 * Used by recipeCost() and by recipes.form.tsx live preview.
 */
export function calculateHppBreakdown(
  db: Db,
  params: {
    ingredientLines: { id: string; ingredientId: string; quantity: number; uomId: string; notes: string | null }[];
    toolLines: { toolId: string; quantity: number }[];
    difficultyLevel: number;
    estimatedLaborMinutes: number;
    /** Decimal 0..1. If omitted, falls back to global db.riskBufferPercentage. */
    riskBufferPercentage?: number;
  },
): HppBreakdown {
  const lines = params.ingredientLines
    .filter((ri) => ri.ingredientId)
    .map((ri) => {
      const ing = db.ingredient.find((i) => i.id === ri.ingredientId);
      if (!ing) return { ...ri, cost: 0 };
      const qtyInPurchase = (() => {
        try { return convert(db, ri.quantity, ri.uomId, ing.purchaseUomId, ing.id); } catch { return 0; }
      })();
      return { ...ri, cost: qtyInPurchase * latestPrice(db, ing.id) };
    });
  const materialCost = lines.reduce((s, l) => s + l.cost, 0);
  const laborCost = (params.estimatedLaborMinutes / 60) * currentLaborRate(db);
  const toolDepreciation = params.toolLines.reduce((s, rt) => {
    const tool = db.tool.find((x) => x.id === rt.toolId);
    return s + (tool ? (tool.purchaseCost / tool.usefulLife) * rt.quantity : 0);
  }, 0);
  const cm = complexityMultiplier(params.difficultyLevel);
  const base = (materialCost + laborCost + toolDepreciation) * cm;
  const riskPct = Number.isFinite(params.riskBufferPercentage)
    ? Math.min(1, Math.max(0, Number(params.riskBufferPercentage)))
    : db.riskBufferPercentage;
  const riskBuffer = base * riskPct;
  return { lines, materialCost, laborCost, toolDepreciation, complexityMultiplier: cm, riskBuffer, hpp: Math.round(base + riskBuffer) };
}

/** product_cost for a recipe: material + labor + tool depreciation, × complexity, + risk buffer. */
export function recipeCost(db: Db, recipeId: string) {
  const recipe = db.recipe.find((r) => r.id === recipeId);
  if (!recipe) return null;
  const ingredientLines = db.recipeIngredient.filter((ri) => ri.recipeId === recipeId);
  const toolLines = db.recipeTool.filter((rt) => rt.recipeId === recipeId);
  return calculateHppBreakdown(db, {
    ingredientLines,
    toolLines,
    difficultyLevel: recipe.difficultyLevel,
    estimatedLaborMinutes: recipe.estimatedLaborMinutes,
    riskBufferPercentage: recipe.riskBufferPercentage,
  });
}

export function activeRecipe(db: Db, productId: string) {
  return db.recipe.filter((r) => r.productId === productId).sort((a, b) => Number(b.isComplete) - Number(a.isComplete) || b.version.localeCompare(a.version))[0];
}

export function targetMargin(db: Db, productId: string) {
  return (db.pricingRule.find((p) => p.productId === productId) ?? db.pricingRule.find((p) => p.productId === null))?.targetMarginPercentage ?? 0.4;
}

/** FR-FBA-04: recommended price = HPP ÷ (1 − margin). */
export const recommendedPrice = (hpp: number, margin: number) => Math.round(hpp / (1 - margin));

/** FR-PIM-03: a recipe is complete only when ingredients, steps and quantities exist. */
export function canBeComplete(steps: string, ingredientCount: number) {
  return steps.trim().length > 0 && ingredientCount > 0;
}

/** Apply a stock movement; returns the transaction and raises/clears alerts. Mutates db. */
export function applyStock(db: Db, ingredientId: string, type: StockTransactionType, qty: number, refs: { productionId?: string | null; orderId?: string | null } = {}) {
  const ing = db.ingredient.find((i) => i.id === ingredientId);
  if (!ing) throw new Error("Bahan tidak ditemukan");
  const before = ing.currentStock;
  let after: number;
  if (type === "in") after = before + qty;
  else if (type === "adjustment") after = qty; // qty = stok hasil hitung fisik
  else after = before - qty;
  after = Math.max(0, Math.round(after * 1000) / 1000);
  ing.currentStock = after;
  const tx = { id: uid("st"), ingredientId, transactionType: type, quantity: qty, stockBefore: before, stockAfter: after, productionId: refs.productionId ?? null, orderId: refs.orderId ?? null, createdAt: nowIso() };
  db.stockTransaction.push(tx);
  const open = db.stockAlert.find((a) => a.ingredientId === ingredientId && !a.isResolved);
  if (after < ing.minimumStock) {
    if (open) open.stockLevel = after;
    else db.stockAlert.push({ id: uid("sa"), ingredientId, stockLevel: after, threshold: ing.minimumStock, isResolved: false, createdAt: nowIso() });
  } else if (open) open.isResolved = true;
  return tx;
}

/** FR-PIM-06: completing a production run deducts recipe quantities × batches from stock. */
export function completeProduction(db: Db, productionId: string) {
  const p = db.production.find((x) => x.id === productionId);
  if (!p || p.status === "completed") return;
  for (const ri of db.recipeIngredient.filter((r) => r.recipeId === p.recipeId)) {
    const ing = db.ingredient.find((i) => i.id === ri.ingredientId)!;
    applyStock(db, ing.id, "out", convert(db, ri.quantity, ri.uomId, ing.purchaseUomId, ing.id) * p.quantity, { productionId: p.id });
  }
  p.status = "completed";
}

/** FR-OCS-06: premium items whose stated budget is below their subtotal need review. */
export function screeningReason(db: Db, items: { productId: string; subtotal: number; statedBudget: number | null }[]) {
  for (const it of items) {
    const prod = db.product.find((p) => p.id === it.productId);
    if (prod?.marketSegment === "premium_artisan" && it.statedBudget != null && it.statedBudget < it.subtotal) {
      return `Budget pelanggan (Rp${it.statedBudget.toLocaleString("id-ID")}) di bawah total ${prod.name} (Rp${it.subtotal.toLocaleString("id-ID")})`;
    }
  }
  return null;
}

export const ORDER_FLOW: OrderStatus[] = ["received", "confirmed", "in_production", "ready", "out_for_delivery", "completed"];

export function nextStatus(s: OrderStatus): OrderStatus | null {
  const i = ORDER_FLOW.indexOf(s);
  return i >= 0 && i < ORDER_FLOW.length - 1 ? ORDER_FLOW[i + 1]! : null;
}

export function setOrderStatus(db: Db, orderId: string, status: OrderStatus, userId: string | null) {
  const o = db.customerOrder.find((x) => x.id === orderId);
  if (!o) return;
  if (o.status === "requires_review" && status === "confirmed" && db.orderReview.some((r) => r.orderId === orderId && r.status !== "approved")) {
    throw new Error("Pesanan perlu disetujui pemilik dulu");
  }
  db.orderStatusHistory.push({ id: uid("h"), orderId, oldStatus: o.status, newStatus: status, changedAt: nowIso(), changedBy: userId });
  o.status = status;
}
