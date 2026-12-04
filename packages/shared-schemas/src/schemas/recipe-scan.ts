import { z } from "zod";
import { AiConfidenceSchema, EstimatePriceDataSchema } from "./ai";

export const ScanRecipeMatchStatusSchema = z.enum(["existing", "new"]);
export const ScanRecipeItemConfidenceSchema = AiConfidenceSchema;

export const ScanRecipeMatchSchema = z.object({
  status: ScanRecipeMatchStatusSchema,
  id: z.uuid().optional(),
  name: z.string().trim().min(1),
  normalizedName: z.string().trim().min(1),
});

export const ScanRecipeUomConversionSchema = z.object({
  fromUomId: z.uuid().optional(),
  fromUomSymbol: z.string().trim().min(1),
  toUomId: z.uuid().optional(),
  toUomSymbol: z.string().trim().min(1),
  factor: z.string().trim().regex(/^\d+(\.\d+)?$/),
  confidence: ScanRecipeItemConfidenceSchema.optional(),
  note: z.string().trim().optional(),
});

const ScanRecipeIngredientBaseSchema = z.object({
  name: z.string().trim().min(1),
  quantity: z.string().trim().optional(),
  uomId: z.uuid().optional(),
  uomSymbol: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  confidence: ScanRecipeItemConfidenceSchema.optional(),
  match: ScanRecipeMatchSchema.optional(),
  priceEstimate: EstimatePriceDataSchema.optional(),
  uomConversion: ScanRecipeUomConversionSchema.optional(),
});

export const ScanRecipeIngredientSchema = ScanRecipeIngredientBaseSchema.extend({
  // Untuk bahan campuran (mis. "Butter Mix Margarine" -> butter + margarine)
  splitInto: z.array(ScanRecipeIngredientBaseSchema).optional(),
});

export const ScanRecipeToolSchema = z.object({
  name: z.string().trim().min(1),
  quantity: z.number().int().positive().optional(),
  confidence: ScanRecipeItemConfidenceSchema.optional(),
  match: ScanRecipeMatchSchema.optional(),
  priceEstimate: EstimatePriceDataSchema.optional(),
});

export const ScanRecipeDataSchema = z.object({
  title: z.string().trim().optional(),
  description: z.string().trim().optional(),
  estimatedLaborMinutes: z.string().trim().optional(),
  steps: z.array(z.string().trim().min(1)).default([]),
  ingredients: z.array(ScanRecipeIngredientSchema).default([]),
  tools: z.array(ScanRecipeToolSchema).default([]),
  warnings: z.array(z.string().trim().min(1)).default([]),
  model: z.string().trim().optional(),
});

export const ScanRecipeResponseSchema = z.object({
  data: ScanRecipeDataSchema,
});

export type ScanRecipeMatchStatus = z.infer<typeof ScanRecipeMatchStatusSchema>;
export type ScanRecipeMatch = z.infer<typeof ScanRecipeMatchSchema>;
export type ScanRecipeIngredient = z.infer<typeof ScanRecipeIngredientSchema>;
export type ScanRecipeTool = z.infer<typeof ScanRecipeToolSchema>;
export type ScanRecipeData = z.infer<typeof ScanRecipeDataSchema>;
export type ScanRecipeResponse = z.infer<typeof ScanRecipeResponseSchema>;
