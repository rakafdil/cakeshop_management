// src/lib/endpoints/ingredients.ts
import { http } from "../api";
import type {
  IngredientListResponse,
  IngredientResponse,
  CreateIngredientDto,
  UpdateIngredientDto,
  IngredientPriceHistoryListResponse,
  IngredientPriceHistoryResponse,
  CreateIngredientPriceHistoryInput,
  UomListResponse,
  UomConversionListResponse,
  UomConversionResponse,
  CreateUomConversionDto,
  UpdateUomConversionDto,
} from "@bakery/shared-schemas";

export type ListQuery = { page?: number; pageSize?: number; q?: string | undefined };

export const ingredientsApi = {
  list: (params: ListQuery, signal?: AbortSignal) =>
    http
      .get<IngredientListResponse>("/ingredients", signal ? { params, signal } : { params })
      .then((r) => r.data),
  create: (body: CreateIngredientDto) =>
    http.post<IngredientResponse>("/ingredients", body).then((r) => r.data.data),
  get: (id: string) => http.get<IngredientResponse>(`/ingredients/${id}`).then((r) => r.data.data),
  update: (id: string, body: UpdateIngredientDto) =>
    http.patch<IngredientResponse>(`/ingredients/${id}`, body).then((r) => r.data.data),
  remove: (id: string) => http.delete(`/ingredients/${id}`).then(() => undefined), // 204
  priceHistory: (id: string, params: { page?: number; pageSize?: number }, signal?: AbortSignal) =>
    http
      .get<IngredientPriceHistoryListResponse>(
        `/ingredients/${id}/price-history`,
        signal ? { params, signal } : { params },
      )
      .then((r) => r.data),
  addPrice: (id: string, body: CreateIngredientPriceHistoryInput) =>
    http
      .post<IngredientPriceHistoryResponse>(`/ingredients/${id}/price-history`, body)
      .then((r) => r.data.data),
};

// dipakai untuk dropdown satuan beli
export const uomsApi = {
  list: (params: ListQuery = {}, signal?: AbortSignal) =>
    http
      .get<UomListResponse>("/uoms", {
        params: { page: params.page ?? 1, pageSize: params.pageSize ?? 100, ...(params.q?.trim() ? { q: params.q.trim() } : {}) },
        ...(signal ? { signal } : {}),
      })
      .then((r) => r.data),
  get: (id: string) =>
    http
      .get<{ data: { id: string; name: string; symbol: string; type: string } }>(`/uoms/${id}`)
      .then((r) => r.data.data),
};

export type UomConversionListQuery = {
  page?: number;
  pageSize?: number;
  ingredientId?: string;
  fromUomId?: string;
  toUomId?: string;
};

export const uomConversionsApi = {
  list: (params: UomConversionListQuery = {}, signal?: AbortSignal) =>
    http
      .get<UomConversionListResponse>("/uom-conversions", signal ? { params, signal } : { params })
      .then((r) => r.data),
  create: (body: CreateUomConversionDto) =>
    http.post<UomConversionResponse>("/uom-conversions", body).then((r) => r.data.data),
  update: (id: string, body: UpdateUomConversionDto) =>
    http.patch<UomConversionResponse>(`/uom-conversions/${id}`, body).then((r) => r.data.data),
  remove: (id: string) => http.delete(`/uom-conversions/${id}`).then(() => undefined),
};

