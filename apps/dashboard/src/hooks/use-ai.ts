import { useMutation } from "@tanstack/react-query";
import type { EstimatePriceInput } from "@bakery/shared-schemas";
import { aiApi } from "@/lib/endpoints/ai";

export function useEstimatePrice() {
  return useMutation({
    mutationFn: (body: EstimatePriceInput) => aiApi.estimatePrice(body),
  });
}

export function useScanRecipe() {
  return useMutation({
    mutationFn: (file: File) => aiApi.scanRecipe(file),
  });
}
