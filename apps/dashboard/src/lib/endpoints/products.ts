import type {
  CreateProductDto,
  ProductCategoryDto as ProductCategory,
  ProductCategoryResponse,
  ProductDetailDto as ProductDetail,
  ProductListResponse,
  ProductResponse,
  UpdateProductDto,
} from "@bakery/shared-schemas";
import { http, resolveApiAssetUrl } from "../api";

export type UploadedImage = {
  key: string;
  url: string;
};

/**
 * Mengubah response upload menjadi URL publik bucket object storage.
 * Jika VITE_STORAGE_PUBLIC_URL diset dan `key` tersedia, URL akan diarahkan langsung ke bucket.
 */
export function resolveBucketImageUrl(uploaded: UploadedImage): string {
  const bucketPublicUrl = (
    import.meta.env["VITE_STORAGE_PUBLIC_URL"] as string | undefined
  )?.trim();

  if (bucketPublicUrl && uploaded.key) {
    return `${bucketPublicUrl.replace(/\/$/, "")}/${uploaded.key.replace(/^\//, "")}`;
  }

  if (/^https?:\/\//i.test(uploaded.url)) {
    return uploaded.url;
  }

  return resolveApiAssetUrl(uploaded.url) ?? uploaded.url;
}

export const productsApi = {
  uploadImage: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return http
      .post<{ data: UploadedImage }>("/products/upload-image", formData)
      .then((r) => r.data.data);
  },
  list: (params?: { page?: number; pageSize?: number; q?: string | undefined }) =>
    http.get<ProductListResponse>("/products", { params }).then((r) => r.data),
  get: (id: string) => http.get<ProductResponse>(`/products/${id}`).then((r) => r.data.data),
  create: (body: CreateProductDto): Promise<ProductDetail> =>
    http.post<ProductResponse>("/products", body).then((r) => r.data.data),
  update: (id: string, body: UpdateProductDto): Promise<ProductDetail> =>
    http.patch<ProductResponse>(`/products/${id}`, body).then((r) => r.data.data),
  remove: (id: string) => http.delete(`/products/${id}`).then(() => undefined),
};

export const productCategoriesApi = {
  list: (params?: { page?: number; pageSize?: number; q?: string | undefined }): Promise<ProductCategory[]> =>
    http
      .get<{ data: ProductCategory[] }>("/product-categories", {
        params: {
          page: params?.page ?? 1,
          pageSize: params?.pageSize ?? 20,
          ...(params?.q?.trim() ? { q: params.q.trim() } : {}),
        },
      })
      .then((r) => r.data.data),
  create: (body: { name: string; description?: string | null }): Promise<ProductCategory> =>
    http.post<ProductCategoryResponse>("/product-categories", body).then((r) => r.data.data),
  remove: (id: string): Promise<void> =>
    http.delete(`/product-categories/${id}`).then(() => undefined),
  get: (id: string): Promise<ProductCategory> =>
    http.get<ProductCategoryResponse>(`/product-categories/${id}`).then((r) => r.data.data),
};
