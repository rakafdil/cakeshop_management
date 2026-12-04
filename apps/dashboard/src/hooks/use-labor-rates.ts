import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { laborRatesApi, type LaborRateListQuery } from "@/lib/endpoints/labor-rates";
import type { CreateLaborRateDto, UpdateLaborRateDto } from "@bakery/shared-schemas";

export const laborRateKeys = {
  all: ["labor-rates"] as const,
  list: (params: LaborRateListQuery) => [...laborRateKeys.all, params] as const,
};

export function useLaborRates(params: LaborRateListQuery = { page: 1, pageSize: 20 }, enabled = true) {
  return useQuery({
    queryKey: laborRateKeys.list(params),
    queryFn: ({ signal }) => laborRatesApi.list(params, signal),
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}

export function useCreateLaborRate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateLaborRateDto) => laborRatesApi.create(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: laborRateKeys.all });
    },
  });
}

export function useUpdateLaborRate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateLaborRateDto }) =>
      laborRatesApi.update(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: laborRateKeys.all });
    },
  });
}