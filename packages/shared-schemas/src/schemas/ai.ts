import { z } from "zod";
import { decimalString, positiveDecimalString } from "./common";

export const AiEstimateTypeSchema = z.enum(["ingredient", "tool"]);
export const AiConfidenceSchema = z.enum(["high", "medium", "low"]);
export const AiSearchProviderSchema = z.enum(["tavily", "groq-browser"]);

export const AiSourceSchema = z.object({
  title: z.string().trim().min(1),
  url: z.string().trim().url(),
});

export const EstimatePriceInputSchema = z.object({
  type: AiEstimateTypeSchema,
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(200),
  uomSymbol: z.string().trim().max(20).optional(),
});

export const IngredientEstimateSchema = z.object({
  type: z.literal("ingredient"),
  name: z.string().trim(),
  suggestedPriceTotal: decimalString("Harga total"),
  suggestedPriceQty: positiveDecimalString("Jumlah"),
  suggestedUomSymbol: z.string().trim().min(1),
  currency: z.literal("IDR"),
  confidence: AiConfidenceSchema,
  sources: z.array(AiSourceSchema).max(8),
  note: z.string().trim().min(1),
  searchProvider: AiSearchProviderSchema,
});

export const ToolEstimateSchema = z.object({
  type: z.literal("tool"),
  name: z.string().trim(),
  suggestedPurchaseCost: decimalString("Harga beli"),
  suggestedUsefulLife: z.number().int().positive(),
  currency: z.literal("IDR"),
  confidence: AiConfidenceSchema,
  sources: z.array(AiSourceSchema).max(8),
  note: z.string().trim().min(1),
  searchProvider: AiSearchProviderSchema,
});

export const EstimatePriceDataSchema = z.discriminatedUnion("type", [
  IngredientEstimateSchema,
  ToolEstimateSchema,
]);

export const EstimatePriceResponseSchema = z.object({
  data: EstimatePriceDataSchema,
});

export type EstimatePriceInput = z.infer<typeof EstimatePriceInputSchema>;
export type EstimatePriceResponse = z.infer<typeof EstimatePriceResponseSchema>;
export type EstimatePriceData = z.infer<typeof EstimatePriceDataSchema>;
export type IngredientEstimate = z.infer<typeof IngredientEstimateSchema>;
export type ToolEstimate = z.infer<typeof ToolEstimateSchema>;
export type AiSource = z.infer<typeof AiSourceSchema>;
