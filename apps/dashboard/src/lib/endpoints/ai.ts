import { http } from "../api";
import type { EstimatePriceData, EstimatePriceInput, EstimatePriceResponse, ScanRecipeData, ScanRecipeResponse } from "@bakery/shared-schemas";
import mockScanRecipe from "./scan-recipe.mock.json";

export const aiApi = {
  estimatePrice: (body: EstimatePriceInput) =>
    http.post<EstimatePriceResponse>("/ai/estimate-price", body).then((r) => r.data.data as EstimatePriceData),
  scanRecipe: async (file: File) => {
    if (import.meta.env["VITE_MOCK_AI_SCAN"] === "true") {
      await new Promise((r) => setTimeout(r, 800));
      return (mockScanRecipe as { data: ScanRecipeData }).data;
    }
    const form = new FormData();
    form.append("image", file);
    return http
      .post<ScanRecipeResponse>("/ai/scan-recipe", form, { timeout: 0 })
      .then((r) => r.data.data as ScanRecipeData);
  },
};
