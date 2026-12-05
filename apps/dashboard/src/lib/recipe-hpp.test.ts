import { describe, expect, it } from "vitest";
import { calculateClientHpp, convertQtyClient } from "./recipe-hpp";

const ingredientsById = new Map([
  ["ing-flour", { id: "ing-flour", standardReferencePrice: "2000", purchaseUomId: "uom-g" }],
  ["ing-sugar", { id: "ing-sugar", standardReferencePrice: "15000", purchaseUomId: "uom-kg" }],
]);
const toolsById = new Map([
  ["tool-mixer", { id: "tool-mixer", purchaseCost: "1000000", usefulLife: "100" }],
]);
const conversions = [
  { ingredientId: null, fromUomId: "uom-kg", toUomId: "uom-g", conversionFactor: "1000" },
];

const base = {
  ings: [] as { ingredientId: string; quantity: string | number; uomId: string }[],
  tools: [] as { toolId: string; quantity: number }[],
  ingredientsById,
  toolsById,
  conversions,
  laborRatePerHour: 20000,
  difficulty: 1,
  estimatedLaborMinutes: 0,
  riskBufferPercentage: 0,
};

describe("calculateClientHpp (live preview)", () => {
  it("menghitung material cost saat bahan ditambah (fallback uomId kosong ke purchaseUomId)", () => {
    const r = calculateClientHpp({
      ...base,
      ings: [{ ingredientId: "ing-flour", quantity: "500", uomId: "" }],
    });
    expect(r.materialCost).toBe(1_000_000);
    expect(r.hpp).toBe(1_000_000);
  });

  it("berubah saat basic info berubah (menit, difficulty, risk buffer)", () => {
    const r = calculateClientHpp({
      ...base,
      ings: [{ ingredientId: "ing-flour", quantity: "500", uomId: "uom-g" }],
      estimatedLaborMinutes: 60,
      difficulty: 3, // cm 1.2
      riskBufferPercentage: 0.1,
    });
    // material 1,000,000; labor (60/60*20000)*1.2 = 24,000; risk 10% of subtotal
    expect(r.materialCost).toBe(1_000_000);
    expect(r.laborCost).toBe(24_000);
    expect(r.riskBuffer).toBe(102_400);
    expect(r.hpp).toBe(1_126_400);
  });

  it("berubah saat alat ditambah", () => {
    const r = calculateClientHpp({
      ...base,
      ings: [{ ingredientId: "ing-flour", quantity: "500", uomId: "uom-g" }],
      tools: [{ toolId: "tool-mixer", quantity: 1 }],
      estimatedLaborMinutes: 60,
      difficulty: 3,
      riskBufferPercentage: 0.1,
    });
    expect(r.toolDepreciation).toBe(10_000); // 1,000,000 / 100
    expect(r.hpp).toBe(1_137_400);
  });

  it("menghitung bahan AI baru dari harga kemasan dan jumlah satuan beli", () => {
    const r = calculateClientHpp({
      ...base,
      ings: [
        {
          key: "draft-butter",
          quantity: "500",
          uomId: "uom-g",
          purchaseUomId: "uom-g",
          standardReferencePrice: "96500",
          standardPurchaseQty: "1000",
        },
      ],
      ingredientsById: new Map(),
    });

    expect(r.materialCost).toBe(48_250);
  });

  it("mengonversi satuan resep ke satuan harga untuk bahan AI baru", () => {
    const r = calculateClientHpp({
      ...base,
      ings: [
        {
          key: "draft-milk",
          quantity: "2",
          uomId: "uom-tbsp",
          purchaseUomId: "uom-ml",
          standardReferencePrice: "3000",
          standardPurchaseQty: "100",
          uomConversion: {
            fromUomId: "uom-tbsp",
            toUomId: "uom-ml",
            factor: "15",
          },
        },
      ],
      ingredientsById: new Map(),
    });

    expect(r.materialCost).toBe(900);
  });

  it("menghitung depresiasi alat AI baru yang belum memiliki ID master", () => {
    const r = calculateClientHpp({
      ...base,
      tools: [{ purchaseCost: "1200000", usefulLife: "36", quantity: 2 }],
      toolsById: new Map(),
    });

    expect(r.toolDepreciation).toBeCloseTo(66_666.6667, 4);
  });

  it("mengonversi UOM bahan (kg -> g) lewat uom_conversion", () => {
    const r = calculateClientHpp({
      ...base,
      ings: [
        { ingredientId: "ing-flour", quantity: "500", uomId: "uom-g" },
        { ingredientId: "ing-sugar", quantity: "0.5", uomId: "uom-kg" },
      ],
      tools: [{ toolId: "tool-mixer", quantity: 1 }],
      estimatedLaborMinutes: 60,
      difficulty: 3,
      riskBufferPercentage: 0.1,
    });
    // sugar 0.5kg = 500g, 500/1000 * 15000 = 7500
    expect(r.materialCost).toBe(1_007_500);
    expect(r.hpp).toBe(1_145_650);
  });

  it("clamp risk buffer ke 0..1", () => {
    const hi = calculateClientHpp({ ...base, ings: [{ ingredientId: "ing-flour", quantity: "1", uomId: "uom-g" }], riskBufferPercentage: 5 });
    const lo = calculateClientHpp({ ...base, ings: [{ ingredientId: "ing-flour", quantity: "1", uomId: "uom-g" }], riskBufferPercentage: -1 });
    expect(hi.riskBuffer).toBe(2000); // 100% of 2000
    expect(lo.riskBuffer).toBe(0);
  });
});

describe("convertQtyClient", () => {
  it("pakai konversi global dan inverse", () => {
    expect(convertQtyClient(1, "uom-kg", "uom-g", "x", conversions)).toBe(1000);
    expect(convertQtyClient(500, "uom-g", "uom-kg", "x", conversions)).toBe(0.5);
  });

  it("prioritaskan konversi spesifik bahan", () => {
    const specific = [
      { ingredientId: "ing-egg", fromUomId: "uom-pcs", toUomId: "uom-g", conversionFactor: "60" },
      ...conversions,
    ];
    expect(convertQtyClient(2, "uom-pcs", "uom-g", "ing-egg", specific)).toBe(120);
  });
});