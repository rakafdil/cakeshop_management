import type {
  CreateRecipeDto,
  RecipeDetailDto,
  RecipeListResponse,
  RecipeResponse,
  UpdateRecipeDto,
} from "@bakery/shared-schemas";
import { http } from "../api";

export type RecipeListQuery = { page?: number; pageSize?: number; q?: string; productId?: string };

export const recipesApi = {
  list: (params: RecipeListQuery = {}, signal?: AbortSignal) =>
    http
      .get<RecipeListResponse>("/recipes", signal ? { params, signal } : { params })
      .then((r) => r.data),
  get: (id: string, signal?: AbortSignal) =>
    http
      .get<RecipeResponse>(`/recipes/${id}`, signal ? { signal } : undefined)
      .then((r) => r.data.data as RecipeDetailDto),
  create: (body: CreateRecipeDto) =>
    http.post<RecipeResponse>("/recipes", body).then((r) => r.data.data as RecipeDetailDto),
  update: (id: string, body: UpdateRecipeDto) =>
    http.patch<RecipeResponse>(`/recipes/${id}`, body).then((r) => r.data.data as RecipeDetailDto),
  remove: (id: string) => http.delete(`/recipes/${id}`).then(() => undefined),
};
