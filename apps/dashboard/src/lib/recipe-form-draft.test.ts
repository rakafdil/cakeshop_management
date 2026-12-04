import { describe, expect, it } from "vitest";
import {
  RECIPE_FORM_DRAFT_KEY,
  clearRecipeFormDraft,
  mergeAddedIngredient,
  mergeAddedTool,
  readRecipeFormDraft,
  writeRecipeFormDraft,
} from "./recipe-form-draft";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

const baseDraft = {
  id: null,
  productId: "p1",
  version: "1.0",
  difficulty: 2,
  minutes: "45",
  riskBufferPercentage: "10",
  steps: ["Campur"],
  ings: [{ key: "l1", ingredientId: "i1", quantity: "100", uomId: "u1", notes: "" }],
  tools: [{ key: "t1", toolId: "tool1", quantity: 1 }],
  complete: false,
  targetMargin: "40",
  finalPrice: "50000",
  activateProduct: false,
};

describe("recipe-form-draft", () => {
  it("returns null when no draft", () => {
    const storage = createMemoryStorage();
    expect(readRecipeFormDraft(storage, null)).toBeNull();
  });

  it("restores draft for matching new-recipe context (id null)", () => {
    const storage = createMemoryStorage({
      [RECIPE_FORM_DRAFT_KEY]: JSON.stringify(baseDraft),
    });
    const draft = readRecipeFormDraft(storage, null);
    expect(draft?.productId).toBe("p1");
    expect(draft?.ings).toHaveLength(1);
  });

  it("restores draft for matching edit-recipe id", () => {
    const storage = createMemoryStorage({
      [RECIPE_FORM_DRAFT_KEY]: JSON.stringify({ ...baseDraft, id: "r1" }),
    });
    expect(readRecipeFormDraft(storage, "r1")?.id).toBe("r1");
  });

  it("does not restore draft when id mismatches", () => {
    const storage = createMemoryStorage({
      [RECIPE_FORM_DRAFT_KEY]: JSON.stringify({ ...baseDraft, id: "r1" }),
    });
    expect(readRecipeFormDraft(storage, "r2")).toBeNull();
    expect(readRecipeFormDraft(storage, null)).toBeNull();
  });

  it("returns null on corrupt JSON", () => {
    const storage = createMemoryStorage({ [RECIPE_FORM_DRAFT_KEY]: "{bad" });
    expect(readRecipeFormDraft(storage, null)).toBeNull();
  });

  it("writes and clears draft", () => {
    const storage = createMemoryStorage();
    writeRecipeFormDraft(storage, baseDraft);
    expect(readRecipeFormDraft(storage, null)?.productId).toBe("p1");
    clearRecipeFormDraft(storage);
    expect(readRecipeFormDraft(storage, null)).toBeNull();
  });

  it("restores draft with scan/autofill unresolved fields (backward-compatible)", () => {
    const storage = createMemoryStorage({
      [RECIPE_FORM_DRAFT_KEY]: JSON.stringify({
        ...baseDraft,
        ings: [
          {
            key: "l-ai",
            ingredientId: "",
            ingredientName: "Tepung Terigu",
            quantity: "200",
            uomId: "",
            uomSymbol: "gr",
            notes: "",
            isNew: true,
            standardReferencePrice: "12000",
          },
        ],
        tools: [
          {
            key: "t-ai",
            toolId: "",
            toolName: "Mixer",
            quantity: 1,
            isNew: true,
            purchaseCost: "500000",
            usefulLife: 100,
          },
        ],
      }),
    });
    const draft = readRecipeFormDraft(storage, null);
    expect(draft?.ings?.[0]?.ingredientName).toBe("Tepung Terigu");
    expect(draft?.ings?.[0]?.isNew).toBe(true);
    expect(draft?.tools?.[0]?.toolName).toBe("Mixer");
    expect(draft?.tools?.[0]?.purchaseCost).toBe("500000");
  });

  it("mergeAddedIngredient adds new and dedupes existing", () => {
    const make = (ingredientId: string) => ({ key: "k", ingredientId, quantity: "", uomId: "", notes: "" });
    const added = mergeAddedIngredient(baseDraft.ings, "i2", make);
    expect(added).toHaveLength(2);
    expect(added[1]!.ingredientId).toBe("i2");
    const deduped = mergeAddedIngredient(added, "i2", make);
    expect(deduped).toHaveLength(2);
  });

  it("mergeAddedTool adds new and dedupes existing", () => {
    const make = (toolId: string) => ({ key: "k", toolId, quantity: 1 });
    const added = mergeAddedTool(baseDraft.tools, "tool2", make);
    expect(added).toHaveLength(2);
    const deduped = mergeAddedTool(added, "tool2", make);
    expect(deduped).toHaveLength(2);
  });
});
