import type { CreateProductDto, UpdateProductDto } from "@bakery/shared-schemas";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell, Button, Card, Chip, Field, Row, inputCls, meta } from "@/components/app-shell";
import { ProductCategorySelector } from "@/components/product/ProductCategorySelector";
import {
  type ProductImageItem,
  ProductImageUploader,
} from "@/components/product/ProductImageUploader";
import { useProduct, useProductMutations } from "@/hooks/use-products";
import { fulfillmentLabel, productionTypeLabel, rupiah, segmentLabel } from "@/lib/db/labels";
import type { FulfillmentType, MarketSegment, ProductionType } from "@/lib/db/types";
import {
  clearProductFormDraft,
  loadProductFormDraft,
  saveProductFormDraft,
} from "@/lib/draft/product-form-draft";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRAFT_KEY_PREFIX = "cakeshop:product-form-draft";

interface ProductFormState {
  name: string;
  description: string;
  productionType: ProductionType;
  batchSize: string;
  fulfillmentType: FulfillmentType;
  marketSegment: MarketSegment;
  isActive: boolean;
  categoryIds: string[];
}

const DEFAULT_FORM_STATE: ProductFormState = {
  name: "",
  description: "",
  productionType: "batch",
  batchSize: "",
  fulfillmentType: "hybrid",
  marketSegment: "everyday_budget",
  isActive: false,
  categoryIds: [],
};

function extractProductSnapshot(product: NonNullable<ReturnType<typeof useProduct>["product"]>): {
  form: ProductFormState;
  imageUrls: string[];
} {
  const record = product as Record<string, unknown>;
  const rawBatchSize = record["batchSize"];
  const rawCategoryIds = Array.isArray(record["categoryIds"])
    ? (record["categoryIds"] as string[])
    : Array.isArray(record["categories"])
      ? (record["categories"] as Array<{ id: string }>).map((c) => c.id)
      : [];

  const imageUrls = product.imageUrls?.length
    ? product.imageUrls
    : product.imageUrl
      ? [product.imageUrl]
      : [];

  return {
    form: {
      name: product.name ?? "",
      description: product.description ?? "",
      productionType: (product.productionType as ProductionType) ?? "batch",
      batchSize: rawBatchSize != null && Number(rawBatchSize) > 0 ? String(rawBatchSize) : "",
      fulfillmentType: (product.fulfillmentType as FulfillmentType) ?? "hybrid",
      marketSegment: (product.marketSegment as MarketSegment) ?? "everyday_budget",
      isActive: product.isActive ?? false,
      categoryIds: rawCategoryIds,
    },
    imageUrls,
  };
}

export const Route = createFileRoute("/products/form")({
  validateSearch: (search: Record<string, unknown>): { id?: string } =>
    typeof search["id"] === "string" ? { id: search["id"] } : {},
  head: () =>
    meta("Form Produk — Cakeshop Manager", "Daftarkan atau ubah detail identitas produk."),
  component: ProductForm,
});

function ProductForm() {
  const { id: productId } = Route.useSearch();
  const navigate = useNavigate();

  const isEditMode = Boolean(productId);
  const draftStorageKey = `${DRAFT_KEY_PREFIX}:${productId ?? "new"}`;

  const { product: existingProduct, isLoading: isLoadingProduct } = useProduct(productId);
  const {
    createProduct,
    updateProduct,
    deleteProduct,
    resolveOrderedBucketUrls,
    isSaving,
    isDeleting,
    isUploadingImages,
  } = useProductMutations();

  const [form, setForm] = useState<ProductFormState>(DEFAULT_FORM_STATE);
  const [images, setImages] = useState<ProductImageItem[]>([]);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);

  const isHydratedRef = useRef(false);
  const skipNextDraftSaveRef = useRef(false);
  const saveSeqRef = useRef(0);
  const restoredBlobUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const trackedRestored = restoredBlobUrlsRef.current;
    return () => {
      for (const url of trackedRestored) {
        URL.revokeObjectURL(url);
      }
      trackedRestored.clear();
    };
  }, []);

  useEffect(() => {
    if (isEditMode && isLoadingProduct) return;

    let cancelled = false;

    async function hydrateFormAndDraft() {
      let baseForm: ProductFormState = { ...DEFAULT_FORM_STATE };
      let baseImages: ProductImageItem[] = [];

      if (existingProduct) {
        const snapshot = extractProductSnapshot(existingProduct);
        baseForm = snapshot.form;
        baseImages = snapshot.imageUrls.map((url) => ({ kind: "uploaded", url }));
      }

      const draft = await loadProductFormDraft<ProductFormState>(draftStorageKey);
      if (cancelled) {
        for (const item of draft.images) {
          if (item.kind === "draft") URL.revokeObjectURL(item.previewUrl);
        }
        return;
      }

      if (draft.hasDraft) {
        if (draft.form) {
          baseForm = { ...baseForm, ...draft.form };
        }
        if (draft.images.length > 0) {
          for (const item of draft.images) {
            if (item.kind === "draft") {
              restoredBlobUrlsRef.current.add(item.previewUrl);
            }
          }
          baseImages = draft.images;
        }
        setHasRestoredDraft(true);
      }

      skipNextDraftSaveRef.current = true;
      setForm(baseForm);
      setImages(baseImages);
      isHydratedRef.current = true;
    }

    void hydrateFormAndDraft();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, isLoadingProduct, existingProduct, draftStorageKey]);

  useEffect(() => {
    if (!isHydratedRef.current || isSaving || isDeleting) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }

    const currentSeq = ++saveSeqRef.current;

    const isPristineNewForm =
      !isEditMode &&
      !form.name.trim() &&
      !form.description.trim() &&
      !form.batchSize.trim() &&
      form.categoryIds.length === 0 &&
      images.length === 0;

    if (isPristineNewForm) {
      void clearProductFormDraft(draftStorageKey);
      return;
    }

    void (async () => {
      if (currentSeq !== saveSeqRef.current) return;
      await saveProductFormDraft(draftStorageKey, form, images);
    })();
  }, [form, images, draftStorageKey, isEditMode, isSaving, isDeleting]);

  const parsedBatchSize = Number(form.batchSize);

  const updateForm = <K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const revokeDraftPreviews = (items: ProductImageItem[]) => {
    for (const item of items) {
      if (item.kind === "draft") {
        URL.revokeObjectURL(item.previewUrl);
        restoredBlobUrlsRef.current.delete(item.previewUrl);
      }
    }
  };

  const handleResetDraft = async () => {
    saveSeqRef.current += 1;
    revokeDraftPreviews(images);
    await clearProductFormDraft(draftStorageKey);
    setHasRestoredDraft(false);

    skipNextDraftSaveRef.current = true;
    if (existingProduct) {
      const snapshot = extractProductSnapshot(existingProduct);
      setForm(snapshot.form);
      setImages(snapshot.imageUrls.map((url) => ({ kind: "uploaded", url })));
    } else {
      setForm(DEFAULT_FORM_STATE);
      setImages([]);
    }

    toast.info("Draft form dan gambar direset");
  };

  const handleSave = async (redirectToRecipe: boolean) => {
    if (!form.name.trim()) {
      toast.error("Nama wajib diisi");
      return;
    }

    if (
      form.productionType === "batch" &&
      (!form.batchSize.trim() || Number.isNaN(parsedBatchSize) || parsedBatchSize <= 0)
    ) {
      toast.error("Ukuran batch harus diisi lebih dari 0");
      return;
    }

    try {
      const finalBucketUrls = await resolveOrderedBucketUrls(images);

      const validCategoryIds = form.categoryIds.filter((cid) => UUID_REGEX.test(cid));
      const preservedBasePrice = existingProduct ? String(existingProduct.basePrice ?? 0) : "0";
      const normalizedBatchSize = form.productionType === "batch" ? parsedBatchSize : null;

      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        imageUrl: finalBucketUrls[0] ?? null,
        imageUrls: finalBucketUrls,
        productionType: form.productionType,
        batchSize: normalizedBatchSize,
        fulfillmentType: form.fulfillmentType,
        marketSegment: form.marketSegment,
        basePrice: preservedBasePrice,
        isActive: form.isActive,
        ...(validCategoryIds.length > 0 ? { categoryIds: validCategoryIds } : {}),
      };

      const savedProduct =
        existingProduct && UUID_REGEX.test(existingProduct.id)
          ? await updateProduct(existingProduct.id, payload as unknown as UpdateProductDto)
          : await createProduct(payload as unknown as CreateProductDto);

      saveSeqRef.current += 1;
      revokeDraftPreviews(images);
      await clearProductFormDraft(draftStorageKey);

      toast.success(existingProduct ? "Produk diperbarui" : "Produk terdaftar");
      if (redirectToRecipe) {
        navigate({ to: "/recipes/form", search: { productId: savedProduct.id }, replace: true });
      } else {
        navigate({ to: "/kitchen", search: { tab: "produk" }, replace: true });
      }
    } catch (err) {
      toast.error((err as Error).message || "Gagal menyimpan produk");
    }
  };

  const handleDelete = async () => {
    if (!existingProduct) return;
    if (
      !window.confirm(
        `Hapus produk "${existingProduct.name}"? Tindakan ini tidak dapat dibatalkan.`,
      )
    ) {
      return;
    }

    try {
      if (UUID_REGEX.test(existingProduct.id)) {
        await deleteProduct(existingProduct.id);
      }
      saveSeqRef.current += 1;
      revokeDraftPreviews(images);
      await clearProductFormDraft(draftStorageKey);

      toast.success("Produk dihapus");
      navigate({ to: "/kitchen", search: { tab: "produk" }, replace: true });
    } catch (err) {
      toast.error((err as Error).message || "Gagal menghapus produk");
    }
  };

  const isBusy = isSaving || isDeleting || isUploadingImages || isLoadingProduct;

  const productRecord = existingProduct as Record<string, unknown> | null;
  const activeRecipeSummary = productRecord?.["activeRecipe"] as
    { version?: number; hpp?: number } | undefined;
  const basePriceNumber = Number(existingProduct?.basePrice ?? 0);

  return (
    <AppShell
      back
      adminOnly
      title={isEditMode ? "Edit produk" : "Daftarkan produk baru"}
      bottomBar={
        !isEditMode ? (
          <div className="flex gap-2">
            <Button
              className="flex-1 bg-secondary py-4 text-secondary-foreground hover:bg-secondary/80"
              disabled={isBusy}
              onClick={() => {
                void handleSave(false);
              }}
            >
              {isUploadingImages ? "Mengupload..." : isSaving ? "Menyimpan..." : "Simpan Draft"}
            </Button>
            <Button
              className="flex-[1.4] py-4"
              disabled={isBusy}
              onClick={() => {
                void handleSave(true);
              }}
            >
              {isUploadingImages
                ? "Mengupload..."
                : isSaving
                  ? "Menyimpan..."
                  : "Simpan & Buat Resep"}
            </Button>
          </div>
        ) : (
          <Button className="w-full py-4" disabled={isBusy} onClick={() => void handleSave(false)}>
            {isUploadingImages ? "Mengupload..." : isSaving ? "Menyimpan..." : "Simpan perubahan"}
          </Button>
        )
      }
    >
      {() =>
        isLoadingProduct ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Memuat detail produk...
          </div>
        ) : (
          <div className="space-y-5 pb-6">
            {hasRestoredDraft && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs">
                <p className="text-foreground">
                  Melanjutkan draft isian & foto yang belum tersimpan.
                </p>
                <button
                  type="button"
                  onClick={() => void handleResetDraft()}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-700 hover:underline dark:text-amber-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            )}

            <ProductImageUploader
              productName={form.name}
              images={images}
              onChange={setImages}
              isUploading={isUploadingImages}
              disabled={isSaving || isDeleting}
            />

            <Field label="Nama produk">
              <input
                value={form.name}
                onChange={(e) => updateForm("name", e.target.value)}
                placeholder="Mis. Fudgy Brownies Sekat 20x20"
                className={inputCls}
              />
            </Field>

            <Field label="Deskripsi">
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => updateForm("description", e.target.value)}
                className={inputCls}
              />
            </Field>

            <ProductCategorySelector
              selectedIds={form.categoryIds}
              onChange={(ids) => updateForm("categoryIds", ids)}
            />

            <Field label="Tipe produksi">
              <div className="flex gap-2">
                {(Object.keys(productionTypeLabel) as ProductionType[]).map((key) => (
                  <Chip
                    key={key}
                    active={form.productionType === key}
                    onClick={() => {
                      updateForm("productionType", key);
                      if (key === "unit") updateForm("batchSize", "1");
                      if (key === "batch" && (!form.batchSize || Number(form.batchSize) < 1)) {
                        updateForm("batchSize", "");
                      }
                    }}
                  >
                    {productionTypeLabel[key]}
                  </Chip>
                ))}
              </div>
            </Field>

            {form.productionType === "batch" ? (
              <Field
                label="Hasil Unit per Batch"
                hint="Berapa unit jual yang dihasilkan dari 1x batch resep. Contoh: 1 loyang dipotong jadi 12 pcs."
              >
                <div className="relative">
                  <input
                    type="number"
                    step="1"
                    min={1}
                    placeholder="Mis. 12"
                    value={form.batchSize}
                    onChange={(e) => updateForm("batchSize", e.target.value)}
                    className={`${inputCls} pr-16 tabular-nums`}
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                    unit
                  </span>
                </div>
              </Field>
            ) : (
              <div className="rounded-xl border border-dashed bg-secondary/30 px-3.5 py-3 text-xs text-muted-foreground">
                Produk unit: 1 produksi = 1 unit jual (batch size otomatis 1).
              </div>
            )}

            <Field label="Pemenuhan">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(fulfillmentLabel) as FulfillmentType[]).map((key) => (
                  <Chip
                    key={key}
                    active={form.fulfillmentType === key}
                    onClick={() => updateForm("fulfillmentType", key)}
                  >
                    {fulfillmentLabel[key]}
                  </Chip>
                ))}
              </div>
            </Field>

            <Field
              label="Segmen pasar"
              hint="Pesanan premium dengan budget di bawah total akan masuk review."
            >
              <div className="flex gap-2">
                {(Object.keys(segmentLabel) as MarketSegment[]).map((key) => (
                  <Chip
                    key={key}
                    active={form.marketSegment === key}
                    onClick={() => updateForm("marketSegment", key)}
                  >
                    {segmentLabel[key]}
                  </Chip>
                ))}
              </div>
            </Field>

            {existingProduct && (
              <Card className="space-y-3 bg-secondary/40">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Resep & Penetapan Harga
                  </p>
                  {activeRecipeSummary?.version != null && (
                    <span className="rounded-full bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      Resep v{activeRecipeSummary.version}
                    </span>
                  )}
                </div>

                {activeRecipeSummary?.hpp != null || basePriceNumber > 0 ? (
                  <div className="space-y-1.5 border-t pt-2.5">
                    {activeRecipeSummary?.hpp != null && (
                      <>
                        <Row l="HPP 1 batch resep" v={rupiah(activeRecipeSummary.hpp)} />
                        {(() => {
                          const effectiveBatchSize =
                            form.productionType === "batch" ? Math.max(1, Math.floor(parsedBatchSize || 1)) : 1;
                          const hppPerUnit = activeRecipeSummary.hpp / effectiveBatchSize;
                          return (
                            <>
                              <Row
                                l={`HPP per unit jual${form.productionType === "batch" ? ` (÷ ${effectiveBatchSize})` : ""}`}
                                v={rupiah(hppPerUnit)}
                              />
                              {form.productionType === "batch" && basePriceNumber > 0 && (
                                <Row l={`Potensi omzet 1 batch (${effectiveBatchSize} unit)`} v={rupiah(basePriceNumber * effectiveBatchSize)} />
                              )}
                            </>
                          );
                        })()}
                      </>
                    )}
                    <Row
                      l="Harga jual per unit (SKU)"
                      v={basePriceNumber > 0 ? rupiah(basePriceNumber) : "Belum diatur"}
                      bold
                    />
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    HPP dan harga jual belum ditetapkan karena produk ini belum memiliki resep.
                  </p>
                )}

                <Link
                  to="/recipes/form"
                  search={{ productId: existingProduct.id }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                >
                  {activeRecipeSummary ? "Ubah resep & harga jual" : "Buat resep & tentukan harga"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Card>
            )}

            {existingProduct && (
              <div className="space-y-3 pt-2">
                <label className="flex items-center justify-between rounded-xl border bg-card p-4 text-sm font-medium">
                  <div>
                    <p>Produk aktif di katalog</p>
                    {basePriceNumber <= 0 && (
                      <p className="text-xs font-normal text-muted-foreground">
                        Atur harga jual di halaman resep sebelum mengaktifkan produk.
                      </p>
                    )}
                  </div>
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => updateForm("isActive", e.target.checked)}
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                </label>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDelete()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3.5 text-sm font-semibold text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {isDeleting ? "Menghapus produk..." : "Hapus produk"}
                </button>
              </div>
            )}
          </div>
        )
      }
    </AppShell>
  );
}

