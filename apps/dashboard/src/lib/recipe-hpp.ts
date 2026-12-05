export const COMPLEXITY_MULTIPLIER: Record<number, number> = {
  1: 1.0,
  2: 1.1,
  3: 1.2,
  4: 1.35,
  5: 1.5,
};

export type HppIngredientLine = {
  ingredientId?: string;
  key?: string;
  quantity: number | string;
  uomId?: string;
  purchaseUomId?: string | null;
  standardReferencePrice?: string | number | null;
  standardPurchaseQty?: string | number | null;
  uomConversion?: {
    fromUomId?: string;
    toUomId?: string;
    factor: string | number;
  };
};

export type HppToolLine = {
  toolId?: string;
  purchaseCost?: string | number | null;
  usefulLife?: string | number | null;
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
 * - material: sum(qtyInPurchaseUom * standardReferencePrice); draft prices are normalized by pack quantity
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
    if (!(Number(l.quantity) > 0)) return sum;
    const lineId = l.ingredientId || l.key;
    const ing = lineId ? params.ingredientsById.get(lineId) : undefined;
    const purchaseUomId = ing?.purchaseUomId || l.uomConversion?.toUomId || l.purchaseUomId;
    if (!purchaseUomId) return sum;
    const fromUomId = l.uomId || purchaseUomId;
    const lineConversion =
      lineId && l.uomConversion?.factor && Number(l.uomConversion.factor) > 0
        ? [
            {
              ingredientId: lineId,
              fromUomId: l.uomConversion.fromUomId || fromUomId,
              toUomId: l.uomConversion.toUomId || purchaseUomId,
              conversionFactor: l.uomConversion.factor,
            },
          ]
        : [];
    const qtyInPurchase = convertQtyClient(
      Number(l.quantity),
      fromUomId,
      purchaseUomId,
      lineId || "",
      [...params.conversions, ...lineConversion],
    );
    const price = ing?.standardReferencePrice ?? l.standardReferencePrice;
    const enteredPurchaseQty = toNum(l.standardPurchaseQty, 1);
    const purchaseQty = enteredPurchaseQty > 0 ? enteredPurchaseQty : 1;
    const referencePrice = ing?.standardReferencePrice != null
      ? toNum(ing.standardReferencePrice, 0)
      : toNum(price, 0) / purchaseQty;
    return sum + qtyInPurchase * referencePrice;
  }, 0);

  const laborCost = (params.estimatedLaborMinutes / 60) * params.laborRatePerHour;
  const toolDepreciation = params.tools.reduce((sum, t) => {
    const tool = t.toolId ? params.toolsById.get(t.toolId) : undefined;
    const purchaseCost = tool?.purchaseCost ?? t.purchaseCost;
    const usefulLife = tool?.usefulLife ?? t.usefulLife;
    const cpu = toNum(purchaseCost, 0) / Math.max(1e-9, toNum(usefulLife, 1));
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