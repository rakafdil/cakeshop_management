export const RECIPE_FORM_DRAFT_KEY = "recipe-form-draft";

export type RecipeFormDraftIngConversion = {
  fromUomId?: string;
  fromUomSymbol?: string;
  toUomId?: string;
  toUomSymbol?: string;
  factor: string;
  confidence?: "high" | "medium" | "low";
  note?: string;
};

export type RecipeFormDraftIng = {
  key: string;
  ingredientId: string;
  ingredientName?: string;
  quantity: string;
  uomId: string;
  uomSymbol?: string;
  notes: string;
  isNew?: boolean;
  standardReferencePrice?: string;
  standardPurchaseQty?: string;
  purchaseUomId?: string;
  purchaseUomSymbol?: string;
  uomConversion?: RecipeFormDraftIngConversion;
};

export type RecipeFormDraftTool = {
  key: string;
  toolId: string;
  toolName?: string;
  quantity: number;
  isNew?: boolean;
  purchaseCost?: string;
  usefulLife?: number;
};

export type RecipeFormDraft = {
  id: string | null;
  productId?: string;
  version?: string;
  difficulty?: number;
  minutes?: string;
  riskBufferPercentage?: string;
  steps?: string[];
  ings?: RecipeFormDraftIng[];
  tools?: RecipeFormDraftTool[];
  complete?: boolean;
  targetMargin?: string;
  finalPrice?: string;
  activateProduct?: boolean;
};

export function readRecipeFormDraft(storage: Pick<Storage, "getItem">, currentId?: string | null): RecipeFormDraft | null {
  try {
    const raw = storage.getItem(RECIPE_FORM_DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as any;
    if (!draft || typeof draft !== "object") return null;
    const draftId = draft.id ?? null;
    const normalizedCurrentId = currentId ?? null;
    if (draftId !== normalizedCurrentId) return null;
    return draft as RecipeFormDraft;
  } catch {
    return null;
  }
}

export function writeRecipeFormDraft(storage: Pick<Storage, "setItem">, draft: RecipeFormDraft): void {
  storage.setItem(RECIPE_FORM_DRAFT_KEY, JSON.stringify(draft));
}

export function clearRecipeFormDraft(storage: Pick<Storage, "removeItem">): void {
  storage.removeItem(RECIPE_FORM_DRAFT_KEY);
}

export function mergeAddedIngredient<T extends { ingredientId: string }>(
  ings: T[],
  ingredientId: string,
  makeLine: (ingredientId: string) => T,
): T[] {
  if (!ingredientId) return ings;
  if (ings.some((l) => l.ingredientId === ingredientId)) return ings;
  return [...ings, makeLine(ingredientId)];
}

export function mergeAddedTool<T extends { toolId: string }>(
  tools: T[],
  toolId: string,
  makeLine: (toolId: string) => T,
): T[] {
  if (!toolId) return tools;
  if (tools.some((l) => l.toolId === toolId)) return tools;
  return [...tools, makeLine(toolId)];
}
