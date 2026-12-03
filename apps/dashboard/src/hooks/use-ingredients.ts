import type {
  CreateIngredientDto,
  CreateIngredientPriceHistoryInput,
  CreateUomConversionDto,
  UpdateIngredientDto,
  UpdateUomConversionDto,
} from "@bakery/shared-schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type ListQuery,
  type UomConversionListQuery,
  ingredientsApi,
  uomConversionsApi,
  uomsApi,
} from "@/lib/endpoints/ingredients";

export const uomKeys = {
  all: ["uoms"] as const,
  list: (params: ListQuery) => [...uomKeys.all, params] as const,
};

export const ingredientKeys = {
  all: ["ingredients"] as const,
  lists: () => [...ingredientKeys.all, "list"] as const,
  list: (params: ListQuery) => [...ingredientKeys.lists(), params] as const,
  details: () => [...ingredientKeys.all, "detail"] as const,
  detail: (id: string) => [...ingredientKeys.details(), id] as const,
  priceHistories: (id: string) => [...ingredientKeys.detail(id), "price-history"] as const,
  priceHistory: (id: string, params: { page?: number; pageSize?: number }) =>
    [...ingredientKeys.priceHistories(id), params] as const,
};

export const uomConversionKeys = {
  all: ["uom-conversions"] as const,
  list: (params: UomConversionListQuery) => [...uomConversionKeys.all, params] as const,
};

export function useUoms(params: ListQuery = {}, enabled = true) {
  return useQuery({
    queryKey: uomKeys.list(params),
    queryFn: ({ signal }) => uomsApi.list(params, signal),
    staleTime: 1000 * 60 * 30,
    enabled,
  });
}

export function useIngredients(params: ListQuery = {}) {
  return useQuery({
    queryKey: ingredientKeys.list(params),
    queryFn: ({ signal }) => ingredientsApi.list(params, signal),
    staleTime: 1000 * 60 * 2,
  });
}

export function useIngredient(id?: string) {
  return useQuery({
    queryKey: ingredientKeys.detail(id ?? ""),
    queryFn: () => ingredientsApi.get(id!),
    enabled: Boolean(id),
    staleTime: 1000 * 60 * 5,
  });
}

export function useIngredientPriceHistory(
  id?: string,
  params: { page?: number; pageSize?: number } = {},
) {
  return useQuery({
    queryKey: ingredientKeys.priceHistory(id ?? "", params),
    queryFn: ({ signal }) => ingredientsApi.priceHistory(id!, params, signal),
    enabled: Boolean(id),
    staleTime: 1000 * 60 * 5,
  });
}

export function useCreateIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateIngredientDto) => ingredientsApi.create(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ingredientKeys.lists() });
    },
  });
}

export function useUpdateIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateIngredientDto }) =>
      ingredientsApi.update(id, body),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ingredientKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ingredientKeys.detail(id) });
    },
  });
}

export function useDeleteIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ingredientsApi.remove(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ingredientKeys.lists() });
      queryClient.removeQueries({ queryKey: ingredientKeys.detail(id) });
    },
  });
}

export function useAddIngredientPrice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CreateIngredientPriceHistoryInput }) =>
      ingredientsApi.addPrice(id, body),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ingredientKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ingredientKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: ingredientKeys.priceHistories(id) });
    },
  });
}

export function useUomConversions(params: UomConversionListQuery = {}, enabled = true) {
  return useQuery({
    queryKey: uomConversionKeys.list(params),
    queryFn: ({ signal }) => uomConversionsApi.list(params, signal),
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}

export function useCreateUomConversion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUomConversionDto) => uomConversionsApi.create(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: uomConversionKeys.all });
    },
  });
}

export function useUpdateUomConversion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateUomConversionDto }) =>
      uomConversionsApi.update(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: uomConversionKeys.all });
    },
  });
}

export function useDeleteUomConversion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => uomConversionsApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: uomConversionKeys.all });
    },
  });
}
