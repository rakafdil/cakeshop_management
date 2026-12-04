import type { CreateRecipeDto, UpdateRecipeDto } from "@bakery/shared-schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { recipesApi, type RecipeListQuery } from "@/lib/endpoints/recipes";

export const recipeKeys = {
  all: ["recipes"] as const,
  lists: () => [...recipeKeys.all, "list"] as const,
  list: (params: RecipeListQuery) => [...recipeKeys.lists(), params] as const,
  details: () => [...recipeKeys.all, "detail"] as const,
  detail: (id: string) => [...recipeKeys.details(), id] as const,
};

export function useRecipes(params: RecipeListQuery = {}) {
  return useQuery({
    queryKey: recipeKeys.list(params),
    queryFn: ({ signal }) => recipesApi.list(params, signal),
    staleTime: 1000 * 60 * 2,
  });
}

export function useRecipe(id?: string) {
  return useQuery({
    queryKey: recipeKeys.detail(id ?? ""),
    queryFn: ({ signal }) => recipesApi.get(id!, signal),
    enabled: Boolean(id),
    staleTime: 1000 * 60 * 5,
  });
}

export function useCreateRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRecipeDto) => recipesApi.create(body),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: recipeKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.setQueryData(recipeKeys.detail(data.id), data);
    },
  });
}

export function useUpdateRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateRecipeDto }) =>
      recipesApi.update(id, body),
    onSuccess: (data, { id }) => {
      queryClient.invalidateQueries({ queryKey: recipeKeys.lists() });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.setQueryData(recipeKeys.detail(id), data);
    },
  });
}

export function useDeleteRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => recipesApi.remove(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: recipeKeys.lists() });
      queryClient.removeQueries({ queryKey: recipeKeys.detail(id) });
    },
  });
}
