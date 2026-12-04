export const COMPLEXITY_MULTIPLIER: Record<number, number> = {
  1: 1.0,
  2: 1.1,
  3: 1.2,
  4: 1.35,
  5: 1.5,
};

export type HppIngredientLine = {
  ingredientId: string;
  quantity: number | string;
  uomId: string;
};

export type HppToolLine = {
  toolId: string;
  quantity: number | string;
};

export type HppIngredient = {
  id: string;
  standardReferencePrice?: string | number | null;
  purchaseUomId?: string | null;
};

export type HppTool = {
  id: string;
  purchaseCost?: string | number | null;
  usefulLife?: string | number | null;
};

export type HppConversion = {
  ingredientId?: string | null;
  fromUomId: string;
  toUomId: string;
  conversionFactor: string | number;
};

export type ClientHppBreakdown = {
  materialCost: number;
  laborCost: number;
  toolDepreciation: number;
  complexityMultiplier: number;
  riskBuffer: number;
  hpp: number;
};

function toNum(v: unknown, fallback = 0) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function convertQtyClient(
  qty: number,
  fromUomId: string,
  toUomId: string,
  ingredientId: string,
  conversions: HppConversion[],
) {
  if (!fromUomId || !toUomId || fromUomId === toUomId) return qty;
  const find = (scope: string | null) => {
    for (const c of conversions) {
      if ((c.ingredientId ?? null) !== scope) continue;
      const f = toNum(c.conversionFactor, NaN);
      if (!Number.isFinite(f) || f <= 0) continue;
      if (c.fromUomId === fromUomId && c.toUomId === toUomId) return qty * f;
      if (c.fromUomId === toUomId && c.toUomId === fromUomId) return qty / f;
    }
    return undefined;
  };
  return find(ingredientId) ?? find(null) ?? 0;
}

/**
 * Client-side HPP preview. Must stay aligned with server recipe.service calculateHpp.
 * - material: sum(qtyInPurchaseUom * standardReferencePrice), conversion ingredient-specific -> global -> inverse
 * - labor: (minutes/60) * ratePerHour
 * - tool depreciation: sum(purchaseCost/usefulLife * qty)
 * - complexityMultiplier applied to labor only (1.0/1.1/1.2/1.35/1.5)
 * - riskBufferPercentage is decimal 0..1, HPP = (material + labor*cm + toolDep) * (1 + risk)
 */
export function calculateClientHpp(params: {
  ings: HppIngredientLine[];
  tools: HppToolLine[];
  ingredientsById: Map<string, HppIngredient>;
  toolsById: Map<string, HppTool>;
  conversions: HppConversion[];
  laborRatePerHour: number;
  difficulty: number;
  estimatedLaborMinutes: number;
  riskBufferPercentage: number; // decimal 0..1
}): ClientHppBreakdown {
  const materialCost = params.ings.reduce((sum, l) => {
    if (!l.ingredientId || !(Number(l.quantity) > 0)) return sum;
    const ing = params.ingredientsById.get(l.ingredientId);
    if (!ing?.purchaseUomId) return sum;
    const fromUomId = l.uomId || ing.purchaseUomId;
    const qtyInPurchase = convertQtyClient(
      Number(l.quantity),
      fromUomId,
      ing.purchaseUomId,
      ing.id,
      params.conversions,
    );
    return sum + qtyInPurchase * toNum(ing.standardReferencePrice, 0);
  }, 0);

  const laborCost = (params.estimatedLaborMinutes / 60) * params.laborRatePerHour;
  const toolDepreciation = params.tools.reduce((sum, t) => {
    if (!t.toolId) return sum;
    const tool = params.toolsById.get(t.toolId);
    if (!tool) return sum;
    const cpu = toNum(tool.purchaseCost, 0) / Math.max(1e-9, toNum(tool.usefulLife, 1));
    return sum + cpu * Math.max(1, toNum(t.quantity, 1));
  }, 0);

  const cm = COMPLEXITY_MULTIPLIER[params.difficulty] ?? 1.0;
  const adjustedLaborCost = laborCost * cm;
  const subtotal = materialCost + adjustedLaborCost + toolDepreciation;
  const riskPct = Math.min(1, Math.max(0, params.riskBufferPercentage));
  const riskBuffer = subtotal * riskPct;
  const hpp = Math.round(subtotal + riskBuffer);
  return {
    materialCost,
    laborCost: adjustedLaborCost,
    toolDepreciation,
    complexityMultiplier: cm,
    riskBuffer,
    hpp,
  };
}