import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, Button, Card, Chip, Field, Row, inputCls, meta } from "@/components/app-shell";
import { ProductCategorySelector } from "@/components/product/ProductCategorySelector";
import { ProductImageUploader } from "@/components/product/ProductImageUploader";
import { fulfillmentLabel, productionTypeLabel, rupiah, segmentLabel } from "@/lib/db/labels";
import { activeRecipe, nowIso, recipeCost } from "@/lib/db/logic";
import { getDb, mutate, useDb } from "@/lib/db/store";
import type { FulfillmentType, MarketSegment, ProductionType } from "@/lib/db/types";
import { productsApi } from "@/lib/endpoints/products";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/products/form")({
  validateSearch: (search: Record<string, unknown>): { id?: string } =>
    typeof search["id"] === "string" ? { id: search["id"] } : {},
  head: () =>
    meta("Form Produk — Cakeshop Manager", "Daftarkan atau ubah detail identitas produk."),
  component: ProductForm,
});

function ProductForm() {
  const { id: productId } = Route.useSearch();
  const db = useDb();
  const navigate = useNavigate();

  const initialDb = getDb();
  const existingProduct = productId
    ? initialDb.product.find((item) => item.id === productId)
    : undefined;

  const initialImages = existingProduct?.imageUrls?.length
    ? existingProduct.imageUrls
    : existingProduct?.imageUrl
      ? [existingProduct.imageUrl]
      : [];

  const [form, setForm] = useState({
    name: existingProduct?.name ?? "",
    description: existingProduct?.description ?? "",
    imageUrls: initialImages,
    productionType: existingProduct?.productionType ?? ("batch" as ProductionType),
    batchSize: existingProduct?.batchSize ? String(existingProduct.batchSize) : "",
    fulfillmentType: existingProduct?.fulfillmentType ?? ("hybrid" as FulfillmentType),
    marketSegment: existingProduct?.marketSegment ?? ("everyday_budget" as MarketSegment),
    // Produk baru otomatis draft (isActive: false) sampai resep & harga ditetapkan
    isActive: existingProduct?.isActive ?? false,
    categoryIds: existingProduct?.categoryIds ?? ([] as string[]),
  });
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const currentRecipe = existingProduct ? activeRecipe(db, existingProduct.id) : undefined;
  const currentCost = currentRecipe ? recipeCost(db, currentRecipe.id) : null;
  const parsedBatchSize = Number(form.batchSize);

  const updateForm = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (redirectToRecipe: boolean) => {
    if (!form.name.trim()) {
      toast.error("Nama wajib diisi");
      return;
    }
    if (isUploadingImage) {
      toast.error("Tunggu upload gambar selesai");
      return;
    }

    if (
      form.productionType === "batch" &&
      (!form.batchSize.trim() || Number.isNaN(parsedBatchSize) || parsedBatchSize <= 0)
    ) {
      toast.error("Ukuran batch harus diisi lebih dari 0");
      return;
    }

    setIsSaving(true);
    try {
      const validCategoryIds = form.categoryIds.filter((cid) => UUID_REGEX.test(cid));
      // Pertahankan basePrice lama saat edit, atau isi "0" untuk produk baru
      const preservedBasePrice = existingProduct ? String(existingProduct.basePrice ?? 0) : "0";
      const normalizedBatchSize = form.productionType === "batch" ? parsedBatchSize : null;

      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        imageUrl: form.imageUrls[0] ?? null,
        imageUrls: form.imageUrls,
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
          ? await productsApi.update(existingProduct.id, payload)
          : await productsApi.create(payload);

      mutate((draft) => {
        const savedId = savedProduct.id;
        const normalizedProduct = {
          name: savedProduct.name,
          description: savedProduct.description ?? null,
          imageUrl: savedProduct.imageUrl ?? null,
          imageUrls: savedProduct.imageUrls ?? [],
          productionType: savedProduct.productionType,
          batchSize: savedProduct.batchSize ?? normalizedBatchSize,
          fulfillmentType: savedProduct.fulfillmentType,
          marketSegment: savedProduct.marketSegment,
          basePrice: Number(savedProduct.basePrice) || 0,
          isActive: savedProduct.isActive,
          categoryIds: form.categoryIds,
        };

        const targetProduct = draft.product.find(
          (item) => item.id === (existingProduct?.id ?? savedId),
        );
        if (targetProduct) {
          Object.assign(targetProduct, { id: savedId, ...normalizedProduct });
        } else {
          draft.product.push({ id: savedId, createdAt: nowIso(), ...normalizedProduct });
        }
      });

      toast.success(existingProduct ? "Produk diperbarui" : "Produk terdaftar");
      if (redirectToRecipe) {
        navigate({ to: "/recipes/form", search: { productId: savedProduct.id }, replace: true });
      } else {
        navigate({ to: "/kitchen", search: { tab: "produk" }, replace: true });
      }
    } catch (err) {
      toast.error((err as Error).message || "Gagal menyimpan produk");
    } finally {
      setIsSaving(false);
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

    setIsDeleting(true);
    try {
      if (UUID_REGEX.test(existingProduct.id)) {
        await productsApi.remove(existingProduct.id);
      }
      mutate((draft) => {
        draft.product = draft.product.filter((item) => item.id !== existingProduct.id);
        draft.pricingRule = draft.pricingRule.filter(
          (rule) => rule.productId !== existingProduct.id,
        );
      });
      toast.success("Produk dihapus");
      navigate({ to: "/kitchen", search: { tab: "produk" }, replace: true });
    } catch (err) {
      toast.error((err as Error).message || "Gagal menghapus produk");
    } finally {
      setIsDeleting(false);
    }
  };

  const isBusy = isSaving || isDeleting || isUploadingImage;

  return (
    <AppShell
      back
      adminOnly
      title={existingProduct ? "Edit produk" : "Daftarkan produk baru"}
      bottomBar={
        !existingProduct ? (
          <div className="flex gap-2">
            <Button
              className="flex-1 bg-secondary py-4 text-secondary-foreground hover:bg-secondary/80"
              disabled={isBusy}
              onClick={() => void handleSave(false)}
            >
              {isSaving ? "Menyimpan..." : "Simpan Draft"}
            </Button>
            <Button
              className="flex-[1.4] py-4"
              disabled={isBusy}
              onClick={() => void handleSave(true)}
            >
              {isSaving ? "Menyimpan..." : "Simpan & Buat Resep"}
            </Button>
          </div>
        ) : (
          <Button className="w-full py-4" disabled={isBusy} onClick={() => void handleSave(false)}>
            {isSaving ? "Menyimpan..." : "Simpan perubahan"}
          </Button>
        )
      }
    >
      {() => (
        <div className="space-y-5 pb-6">
          <ProductImageUploader
            productName={form.name}
            imageUrls={form.imageUrls}
            onChange={(urls) => updateForm("imageUrls", urls)}
            onUploadingChange={setIsUploadingImage}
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
                  onClick={() => updateForm("productionType", key)}
                >
                  {productionTypeLabel[key]}
                </Chip>
              ))}
            </div>
          </Field>

          {form.productionType === "batch" && (
            <Field
              label="Ukuran batch"
              hint="Jumlah unit yang dihasilkan per batch. Digunakan untuk menghitung HPP per unit."
            >
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  min={1}
                  placeholder="Mis. 25"
                  value={form.batchSize}
                  onChange={(e) => updateForm("batchSize", e.target.value)}
                  className={`${inputCls} pr-16 tabular-nums`}
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                  unit
                </span>
              </div>
            </Field>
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

          {/* Ringkasan HPP & Harga (Read-Only saat Edit Produk) */}
          {existingProduct && (
            <Card className="space-y-3 bg-secondary/40">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Resep & Penetapan Harga
                </p>
                {currentRecipe && (
                  <span className="rounded-full bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Resep v{currentRecipe.version}
                  </span>
                )}
              </div>

              {currentRecipe && currentCost ? (
                <div className="space-y-1.5 border-t pt-2.5">
                  <Row l="Baseline HPP (dari resep)" v={rupiah(currentCost.hpp)} />
                  {form.productionType === "batch" && parsedBatchSize > 0 && (
                    <Row
                      l={`Estimasi HPP per unit (÷ ${parsedBatchSize})`}
                      v={rupiah(currentCost.hpp / parsedBatchSize)}
                    />
                  )}
                  <Row
                    l={`Harga jual (${form.productionType === "batch" ? "per batch" : "per unit"})`}
                    v={
                      existingProduct.basePrice > 0
                        ? rupiah(existingProduct.basePrice)
                        : "Belum diatur"
                    }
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
                {currentRecipe ? "Ubah resep & harga jual" : "Buat resep & tentukan harga"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Card>
          )}

          {/* Status & Danger Zone (Hanya saat Edit) */}
          {existingProduct && (
            <div className="space-y-3 pt-2">
              <label className="flex items-center justify-between rounded-xl border bg-card p-4 text-sm font-medium">
                <div>
                  <p>Produk aktif di katalog</p>
                  {existingProduct.basePrice <= 0 && (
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
      )}
    </AppShell>
  );
}
