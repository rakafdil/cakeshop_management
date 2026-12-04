import { describe, expect, test } from "bun:test";
import { CreateRecipeIngredientInputSchema, CreateRecipeToolInputSchema } from "./catalog";
import { ScanRecipeDataSchema } from "./recipe-scan";

describe("Recipe scan schemas", () => {
  test("accepts legacy ingredient line with IDs", () => {
    const parsed = CreateRecipeIngredientInputSchema.safeParse({
      ingredientId: "a0000000-0000-4000-8000-000000000001",
      quantity: "200",
      uomId: "b0000000-0000-4000-8000-000000000001",
    });
    expect(parsed.success).toBe(true);
  });

  test("accepts name-based ingredient line for scan autofill", () => {
    const parsed = CreateRecipeIngredientInputSchema.safeParse({
      ingredientName: "Tepung Terigu",
      quantity: "200",
      uomSymbol: "gr",
      standardReferencePrice: "12000",
    });
    expect(parsed.success).toBe(true);
  });

  test("rejects ingredient line without id and name", () => {
    const parsed = CreateRecipeIngredientInputSchema.safeParse({
      quantity: "200",
      uomId: "b0000000-0000-0000-0000-000000000001",
    });
    expect(parsed.success).toBe(false);
  });

  test("accepts legacy tool line with ID and name-based tool line", () => {
    expect(
      CreateRecipeToolInputSchema.safeParse({
        toolId: "c0000000-0000-4000-8000-000000000001",
        quantity: 1,
      }).success,
    ).toBe(true);

    expect(
      CreateRecipeToolInputSchema.safeParse({
        toolName: "Mixer",
        quantity: 1,
        purchaseCost: "500000",
        usefulLife: 100,
      }).success,
    ).toBe(true);
  });

  test("parses scan response data", () => {
    const parsed = ScanRecipeDataSchema.safeParse({
      title: "Bolu Coklat",
      steps: ["Campur bahan", "Panggang"],
      ingredients: [{ name: "tepung terigu", quantity: "200", uomSymbol: "gr", notes: "" }],
      tools: [{ name: "mixer", quantity: 1 }],
      warnings: [],
      model: "gemini-test",
    });
    expect(parsed.success).toBe(true);
  });
});
