import { describe, expect, test } from "bun:test";
import { CreateProductSchema, UpdateProductSchema } from "./catalog";

describe("Product batchSize normalization (SKU/unit model)", () => {
  test("unit product defaults batchSize to 1 when omitted", () => {
    const parsed = CreateProductSchema.parse({
      name: "Kue Sus",
      productionType: "unit",
      fulfillmentType: "ready_stock",
      marketSegment: "everyday_budget",
      basePrice: "8000",
    });
    expect(parsed.batchSize).toBe(1);
  });

  test("unit product rejects batchSize other than 1", () => {
    const parsed = CreateProductSchema.safeParse({
      name: "Kue Sus",
      productionType: "unit",
      fulfillmentType: "ready_stock",
      marketSegment: "everyday_budget",
      basePrice: "8000",
      batchSize: 12,
    });
    expect(parsed.success).toBe(false);
  });

  test("batch product requires batchSize >= 1", () => {
    const missing = CreateProductSchema.safeParse({
      name: "Chiffon",
      productionType: "batch",
      fulfillmentType: "hybrid",
      marketSegment: "everyday_budget",
      basePrice: "25000",
    });
    expect(missing.success).toBe(false);

    const zero = CreateProductSchema.safeParse({
      name: "Chiffon",
      productionType: "batch",
      fulfillmentType: "hybrid",
      marketSegment: "everyday_budget",
      basePrice: "25000",
      batchSize: 0,
    });
    expect(zero.success).toBe(false);
  });

  test("batch product keeps integer batchSize", () => {
    const parsed = CreateProductSchema.parse({
      name: "Chiffon",
      productionType: "batch",
      fulfillmentType: "hybrid",
      marketSegment: "everyday_budget",
      basePrice: "25000",
      batchSize: 12,
    });
    expect(parsed.batchSize).toBe(12);
  });

  test("update schema normalizes unit batchSize=1 and rejects invalid batch", () => {
    const unit = UpdateProductSchema.parse({ productionType: "unit", batchSize: 1 });
    expect(unit.batchSize).toBe(1);

    const badUnit = UpdateProductSchema.safeParse({ productionType: "unit", batchSize: 2 });
    expect(badUnit.success).toBe(false);

    const badBatch = UpdateProductSchema.safeParse({ productionType: "batch", batchSize: null });
    expect(badBatch.success).toBe(false);
  });
});
