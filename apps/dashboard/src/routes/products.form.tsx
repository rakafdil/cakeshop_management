import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, Button, Chip, Field, inputCls, meta } from "@/components/app-shell";
import { fulfillmentLabel, productionTypeLabel, segmentLabel } from "@/lib/db/labels";
import { activeRecipe, nowIso, recipeCost, uid } from "@/lib/db/logic";
import { getDb, mutate, useDb } from "@/lib/db/store";
import type { FulfillmentType, MarketSegment, ProductionType } from "@/lib/db/types";
import { productsApi } from "@/lib/endpoints/products";
import { ProductCategorySelector } from "@/components/product/ProductCategorySelector";
import { ProductImageUploader } from "@/components/product/ProductImageUploader";
import { ProductPricingSection } from "@/components/product/ProductPricingSection";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/products/form")({
  validateSearch: (search: Record<string, unknown>): { id?: string } =>
    typeof search["id"] === "string" ? { id: search["id"] } : {},
  head: () =>
    meta("Form Produk — Cakeshop Manager", "Tambah atau ubah produk dan aturan harganya."),
  component: ProductForm,
});

function ProductForm() {
  const { id: productId } = Route.useSearch();
  const db = useDb();
  const navigate = useNavigate();

  // Inisialisasi data awal dari store
  const initialDb = getDb();
  const existingProduct = productId
    ? initialDb.product.find((item) => item.id === productId)
    : undefined;

  const initialImages = existingProduct?.imageUrls?.length
    ? existingProduct.imageUrls
    : existingProduct?.imageUrl
      ? [existingProduct.imageUrl]
      : [];

  const existingRule = existingProduct
    ? initialDb.pricingRule.find((rule) => rule.productId === existingProduct.id)
    : undefined;
  const globalMargin =
    initialDb.pricingRule.find((rule) => rule.productId === null)?.targetMarginPercentage ?? 0.4;

  // State formulir
  const [form, setForm] = useState({
    name: existingProduct?.name ?? "",
    description: existingProduct?.description ?? "",
    imageUrls: initialImages,
    productionType: existingProduct?.productionType ?? ("batch" as ProductionType),
    fulfillmentType: existingProduct?.fulfillmentType ?? ("hybrid" as FulfillmentType),
    marketSegment: existingProduct?.marketSegment ?? ("everyday_budget" as MarketSegment),
    basePrice: String(existingProduct?.basePrice ?? ""),
    isActive: existingProduct?.isActive ?? true,
    categoryIds: existingProduct?.categoryIds ?? ([] as string[]),
  });
  const [margin, setMargin] = useState(
    String(Math.round((existingRule?.targetMarginPercentage ?? globalMargin) * 100)),
  );
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Data resep aktif untuk perhitungan HPP
  const currentRecipe = existingProduct ? activeRecipe(db, existingProduct.id) : undefined;
  const currentCost = currentRecipe ? recipeCost(db, currentRecipe.id) : null;

  const updateForm = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (redirectToRecipe = false) => {
    if (!form.name.trim()) return toast.error("Nama wajib diisi");
    if (!(Number(form.basePrice) >= 0)) return toast.error("Harga tidak valid");
    if (!(Number(margin) >= 0 && Number(margin) < 100)) return toast.error("Margin harus 0–99%");
    if (isUploadingImage) return toast.error("Tunggu upload gambar selesai");

    setIsSaving(true);
    try {
      const validCategoryIds = form.categoryIds.filter((cid) => UUID_REGEX.test(cid));
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        imageUrl: form.imageUrls[0] ?? null,
        imageUrls: form.imageUrls,
        productionType: form.productionType,
        fulfillmentType: form.fulfillmentType,
        marketSegment: form.marketSegment,
        basePrice: String(Number(form.basePrice) || 0),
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

        // Sinkronisasi aturan margin khusus produk
        const targetMargin = Number(margin) / 100;
        const existingPricingRule = draft.pricingRule.find((rule) => rule.productId === savedId);
        if (targetMargin === globalMargin) {
          draft.pricingRule = draft.pricingRule.filter((rule) => rule.productId !== savedId);
        } else if (existingPricingRule) {
          existingPricingRule.targetMarginPercentage = targetMargin;
        } else {
          draft.pricingRule.push({
            id: uid("pru"),
            productId: savedId,
            targetMarginPercentage: targetMargin,
          });
        }
      });

      toast.success("Produk disimpan");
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

  return (
    <AppShell
      back
      adminOnly
      title={existingProduct ? "Edit produk" : "Produk baru"}
      bottomBar={
        <div className="flex gap-2">
          {!currentRecipe && (
            <Button
              className="flex-1 bg-secondary py-4 text-secondary-foreground hover:bg-secondary/80"
              disabled={isSaving || isUploadingImage}
              onClick={() => void handleSave(true)}
            >
              {isSaving ? "Menyimpan..." : "Simpan & Buat Resep"}
            </Button>
          )}
          <Button
            className={`py-4 ${currentRecipe ? "w-full" : "flex-1"}`}
            disabled={isSaving || isUploadingImage}
            onClick={() => void handleSave(false)}
          >
            {isSaving ? "Menyimpan..." : "Simpan produk"}
          </Button>
        </div>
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

          <ProductPricingSection
            productId={existingProduct?.id}
            productionType={form.productionType}
            basePrice={form.basePrice}
            margin={margin}
            recipeVersion={currentRecipe?.version}
            recipeHpp={currentCost?.hpp ?? null}
            onBasePriceChange={(digits) => updateForm("basePrice", digits)}
            onMarginChange={setMargin}
          />

          {existingProduct && (
            <label className="flex items-center justify-between rounded-xl border bg-card p-4 text-sm font-medium">
              Produk aktif
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => updateForm("isActive", e.target.checked)}
                className="h-5 w-5 accent-[var(--accent)]"
              />
            </label>
          )}
        </div>
      )}
    </AppShell>
  );
}
