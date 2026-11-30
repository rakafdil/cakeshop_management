import type { CreateProductDto, UpdateProductDto } from "@bakery/shared-schemas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProductImageItem } from "@/components/product/ProductImageUploader";
import { productCategoriesApi, productsApi, resolveBucketImageUrl } from "@/lib/endpoints/products";

export type ProductListParams = {
  page?: number;
  pageSize?: number;
  q?: string;
};

export const productKeys = {
  all: ["products"] as const,
  lists: () => [...productKeys.all, "list"] as const,
  list: (params?: ProductListParams) => [...productKeys.lists(), params ?? {}] as const,
  details: () => [...productKeys.all, "detail"] as const,
  detail: (id: string) => [...productKeys.details(), id] as const,
  categories: ["product-categories"] as const,
};

export function useProducts(params?: ProductListParams) {
  const queryParams: ProductListParams = {
    ...(params?.page !== undefined ? { page: params.page } : {}),
    ...(params?.pageSize !== undefined ? { pageSize: params.pageSize } : {}),
    ...(params?.q !== undefined ? { q: params.q } : {}),
  };

  const query = useQuery({
    queryKey: productKeys.list(queryParams),
    queryFn: () => productsApi.list(queryParams),
  });

  return {
    products: query.data?.data ?? [],
    pagination: query.data?.pagination,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useProduct(id?: string) {
  const query = useQuery({
    queryKey: productKeys.detail(id ?? ""),
    queryFn: () => productsApi.get(id!),
    enabled: Boolean(id),
  });

  return {
    product: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useProductCategories() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: productKeys.categories,
    queryFn: () => productCategoriesApi.list(),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const createMutation = useMutation({
    mutationFn: (body: { name: string; description?: string | null }) =>
      productCategoriesApi.create(body),
    onSuccess: (created) => {
      queryClient.setQueryData(
        productKeys.categories,
        (prev: Awaited<ReturnType<typeof productCategoriesApi.list>> | undefined) =>
          prev ? [...prev, created] : [created],
      );
      void queryClient.invalidateQueries({ queryKey: productKeys.categories });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => productCategoriesApi.remove(id),
    onSuccess: (_, deletedId) => {
      queryClient.setQueryData(
        productKeys.categories,
        (prev: Awaited<ReturnType<typeof productCategoriesApi.list>> | undefined) =>
          prev ? prev.filter((c) => c.id !== deletedId) : prev,
      );
      void queryClient.invalidateQueries({ queryKey: productKeys.categories });
      void queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });

  return {
    categories: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    createCategory: createMutation.mutateAsync,
    isCreatingCategory: createMutation.isPending,
    deleteCategory: deleteMutation.mutateAsync,
    isDeletingCategory: deleteMutation.isPending,
  };
}

export function useProductMutations() {
  const queryClient = useQueryClient();

  const uploadImagesMutation = useMutation({
    mutationFn: (items: ProductImageItem[]) =>
      Promise.all(
        items.map(async (item) => {
          if (item.kind === "uploaded") {
            return item.url;
          }
          const uploaded = await productsApi.uploadImage(item.file);
          return resolveBucketImageUrl(uploaded);
        }),
      ),
  });

  const createMutation = useMutation({
    mutationFn: (body: CreateProductDto) => productsApi.create(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(productKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateProductDto }) =>
      productsApi.update(id, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(productKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => productsApi.remove(id),
    onSuccess: (_, deletedId) => {
      queryClient.removeQueries({ queryKey: productKeys.detail(deletedId) });
      void queryClient.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });

  return {
    createProduct: createMutation.mutateAsync,
    updateProduct: (id: string, body: UpdateProductDto) => updateMutation.mutateAsync({ id, body }),
    deleteProduct: deleteMutation.mutateAsync,
    resolveOrderedBucketUrls: uploadImagesMutation.mutateAsync,
    isSaving: createMutation.isPending || updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isUploadingImages: uploadImagesMutation.isPending,
  };
}
