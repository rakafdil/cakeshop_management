import type { CreateToolDto, UpdateToolDto } from "@bakery/shared-schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ListQuery, toolsApi } from "@/lib/endpoints/tools";

export const toolKeys = {
  all: ["tools"] as const,
  lists: () => [...toolKeys.all, "list"] as const,
  list: (params: ListQuery) => [...toolKeys.lists(), params] as const,
  details: () => [...toolKeys.all, "detail"] as const,
  detail: (id: string) => [...toolKeys.details(), id] as const,
};

export function useTools(params: ListQuery = {}) {
  return useQuery({
    queryKey: toolKeys.list(params),
    queryFn: ({ signal }) => toolsApi.list(params, signal),
    staleTime: 1000 * 60 * 2,
  });
}

export function useTool(id?: string) {
  return useQuery({
    queryKey: toolKeys.detail(id ?? ""),
    queryFn: () => toolsApi.get(id!),
    enabled: Boolean(id),
    staleTime: 1000 * 60 * 5,
  });
}

export function useCreateTool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateToolDto) => toolsApi.create(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: toolKeys.lists() });
    },
  });
}

export function useUpdateTool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateToolDto }) => toolsApi.update(id, body),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: toolKeys.lists() });
      queryClient.invalidateQueries({ queryKey: toolKeys.detail(id) });
    },
  });
}

export function useDeleteTool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => toolsApi.remove(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: toolKeys.lists() });
      queryClient.removeQueries({ queryKey: toolKeys.detail(id) });
    },
  });
}
