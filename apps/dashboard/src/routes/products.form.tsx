import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ImagePlus, Loader2, Plus, Star, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell, Button, Card, Chip, Field, Row, inputCls, meta } from "@/components/app-shell";
import { resolveApiAssetUrl } from "@/lib/api";
import { fulfillmentLabel, productionTypeLabel, rupiah, segmentLabel } from "@/lib/db/labels";
import { activeRecipe, nowIso, recipeCost, recommendedPrice, uid } from "@/lib/db/logic";
import { getDb, mutate, useDb } from "@/lib/db/store";
import type { FulfillmentType, MarketSegment, ProductionType } from "@/lib/db/types";
import { productCategoriesApi, productsApi } from "@/lib/endpoints/products";

export const Route = createFileRoute("/products/form")({
  validateSearch: (s: Record<string, unknown>): { id?: string } => (typeof s["id"] === "string" ? { id: s["id"] } : {}),
  head: () => meta("Form Produk — Cakeshop Manager", "Tambah atau ubah produk dan aturan harganya."),
  component: ProductForm,
});

function ProductForm() {
  const { id } = Route.useSearch();
  const db = useDb();
  const nav = useNavigate();
  const init = getDb();
  const ex = id ? init.product.find((p) => p.id === id) : undefined;
  const initialImages = ex?.imageUrls?.length ? ex.imageUrls : ex?.imageUrl ? [ex.imageUrl] : [];
  const [f, setF] = useState({
    name: ex?.name ?? "", description: ex?.description ?? "", imageUrls: initialImages,
    productionType: ex?.productionType ?? ("batch" as ProductionType),
    fulfillmentType: ex?.fulfillmentType ?? ("hybrid" as FulfillmentType), marketSegment: ex?.marketSegment ?? ("everyday_budget" as MarketSegment),
    basePrice: String(ex?.basePrice ?? ""), isActive: ex?.isActive ?? true, categoryIds: ex?.categoryIds ?? ([] as string[]),
  });
  const [uploadingCount, setUploadingCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [pendingPreviews, setPendingPreviews] = useState<Array<{ id: string; url: string }>>([]);
  const previewUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    productCategoriesApi
      .list()
      .then((categories) => {
        if (cancelled || categories.length === 0) return;
        mutate((d) => {
          for (const cat of categories) {
            if (!d.productCategory.some((x) => x.id === cat.id)) {
              d.productCategory.push({
                id: cat.id,
                name: cat.name,
                description: cat.description ?? null,
              });
            }
          }
        });
      })
      .catch(() => {
        /* biarkan kategori lokal jika API belum siap */
      });
    return () => {
      cancelled = true;
      for (const u of previewUrlsRef.current) URL.revokeObjectURL(u);
    };
  }, []);
  const rule = ex ? init.pricingRule.find((r) => r.productId === ex.id) : undefined;
  const globalMargin = init.pricingRule.find((r) => r.productId === null)?.targetMarginPercentage ?? 0.4;
  const [margin, setMargin] = useState(String(Math.round((rule?.targetMarginPercentage ?? globalMargin) * 100)));
  const [simulatedHpp, setSimulatedHpp] = useState("");
  const recipe = ex ? activeRecipe(db, ex.id) : undefined;
  const cost = recipe ? recipeCost(db, recipe.id) : null;
  const marginNum = Number(margin);
  const validMargin = margin !== "" && marginNum >= 0 && marginNum < 100;
  const effectiveHpp = cost?.hpp ?? (simulatedHpp ? Number(simulatedHpp) : null);
  const rec = effectiveHpp != null && effectiveHpp > 0 && validMargin ? recommendedPrice(effectiveHpp, marginNum / 100) : null;
  const basePriceNum = Number(f.basePrice) || 0;
  const unitLabel = f.productionType === "batch" ? "per batch" : "per pcs / unit";

  const formatThousands = (digits: string) => {
    if (!digits) return "";
    const num = Number(digits);
    return Number.isFinite(num) ? num.toLocaleString("id-ID") : "";
  };

  const uploadingImage = uploadingCount > 0;

  const handleImagesChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const fileList = Array.from(files);
    const items = fileList.map((file) => {
      const objectUrl = URL.createObjectURL(file);
      previewUrlsRef.current.push(objectUrl);
      return { id: crypto.randomUUID(), file, url: objectUrl };
    });

    setPendingPreviews((prev) => [...prev, ...items.map(({ id: itemId, url }) => ({ id: itemId, url }))]);
    setUploadingCount((c) => c + items.length);

    let successCount = 0;
    await Promise.all(
      items.map(async ({ id: itemId, file, url }) => {
        try {
          const uploaded = await productsApi.uploadImage(file);
          setF((prev) => ({ ...prev, imageUrls: [...prev.imageUrls, uploaded.url] }));
          successCount += 1;
        } catch (err) {
          toast.error((err as Error).message || `Gagal mengupload ${file.name}`);
        } finally {
          setPendingPreviews((prev) => prev.filter((p) => p.id !== itemId));
          URL.revokeObjectURL(url);
          setUploadingCount((c) => Math.max(0, c - 1));
        }
      }),
    );

    if (successCount > 0) {
      toast.success(`${successCount} gambar berhasil diupload ke katalog`);
    }
  };

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const save = async (redirectToRecipe = false) => {
    if (!f.name.trim()) { toast.error("Nama wajib diisi"); return; }
    if (!(Number(f.basePrice) >= 0)) { toast.error("Harga tidak valid"); return; }
    if (!(Number(margin) >= 0 && Number(margin) < 100)) { toast.error("Margin harus 0–99%"); return; }
    if (uploadingImage) { toast.error("Tunggu upload gambar selesai"); return; }

    setSaving(true);
    try {
      const validCategoryIds = f.categoryIds.filter((cid) => UUID_RE.test(cid));
      const payload = {
        name: f.name.trim(),
        description: f.description.trim() || null,
        imageUrl: f.imageUrls[0] ?? null,
        imageUrls: f.imageUrls,
        productionType: f.productionType,
        fulfillmentType: f.fulfillmentType,
        marketSegment: f.marketSegment,
        basePrice: String(Number(f.basePrice) || 0),
        isActive: f.isActive,
        ...(validCategoryIds.length > 0 ? { categoryIds: validCategoryIds } : {}),
      };

      const savedProduct = ex && UUID_RE.test(ex.id)
        ? await productsApi.update(ex.id, payload)
        : await productsApi.create(payload);

      mutate((d) => {
        const pid = savedProduct.id;
        const data = {
          name: savedProduct.name,
          description: savedProduct.description ?? null,
          imageUrl: savedProduct.imageUrl ?? null,
          imageUrls: savedProduct.imageUrls ?? [],
          productionType: savedProduct.productionType,
          fulfillmentType: savedProduct.fulfillmentType,
          marketSegment: savedProduct.marketSegment,
          basePrice: Number(savedProduct.basePrice) || 0,
          isActive: savedProduct.isActive,
          categoryIds: f.categoryIds,
        };
        const p = d.product.find((x) => x.id === (ex?.id ?? pid));
        if (p) Object.assign(p, { id: pid, ...data });
        else d.product.push({ id: pid, createdAt: nowIso(), ...data });
        const m = Number(margin) / 100;
        const r = d.pricingRule.find((x) => x.productId === pid);
        if (m === globalMargin) d.pricingRule = d.pricingRule.filter((x) => x.productId !== pid);
        else if (r) r.targetMarginPercentage = m;
        else d.pricingRule.push({ id: uid("pru"), productId: pid, targetMarginPercentage: m });
      });
      toast.success("Produk disimpan");
      if (redirectToRecipe) {
        nav({ to: "/recipes/form", search: { productId: savedProduct.id }, replace: true });
      } else {
        nav({ to: "/kitchen", search: { tab: "produk" }, replace: true });
      }
    } catch (err) {
      toast.error((err as Error).message || "Gagal menyimpan produk");
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      toast.error("Nama kategori wajib diisi");
      return;
    }
    const existing = db.productCategory.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      setF((prev) => ({
        ...prev,
        categoryIds: prev.categoryIds.includes(existing.id)
          ? prev.categoryIds
          : [...prev.categoryIds, existing.id],
      }));
      setNewCategoryName("");
      setShowAddCategory(false);
      toast.info(`Kategori "${existing.name}" dipilih`);
      return;
    }

    setAddingCategory(true);
    try {
      const created = await productCategoriesApi.create({ name: trimmed });
      mutate((d) => {
        if (!d.productCategory.some((x) => x.id === created.id)) {
          d.productCategory.push({
            id: created.id,
            name: created.name,
            description: created.description ?? null,
          });
        }
      });
      setF((prev) => ({ ...prev, categoryIds: [...prev.categoryIds, created.id] }));
      setNewCategoryName("");
      setShowAddCategory(false);
      toast.success(`Kategori "${created.name}" ditambahkan`);
    } catch (err) {
      toast.error((err as Error).message || "Gagal menambahkan kategori");
    } finally {
      setAddingCategory(false);
    }
  };

  const setPrimaryImage = (idx: number) => {
    if (idx <= 0) return;
    setF((prev) => {
      const next = [...prev.imageUrls];
      const [picked] = next.splice(idx, 1);
      if (picked) next.unshift(picked);
      return { ...prev, imageUrls: next };
    });
    toast.success("Foto utama diubah");
  };

  return (
    <AppShell
      back
      adminOnly
      title={ex ? "Edit produk" : "Produk baru"}
      bottomBar={
        <div className="flex gap-2">
          {!recipe && (
            <Button
              className="flex-1 py-4 bg-secondary text-secondary-foreground hover:bg-secondary/80"
              disabled={saving || uploadingImage}
              onClick={() => void save(true)}
            >
              {saving ? "Menyimpan..." : "Simpan & Buat Resep"}
            </Button>
          )}
          <Button className={`py-4 ${recipe ? "w-full" : "flex-1"}`} disabled={saving || uploadingImage} onClick={() => void save(false)}>
            {saving ? "Menyimpan..." : "Simpan produk"}
          </Button>
        </div>
      }
    >
      {() => (
        <div className="space-y-5 pb-6">
          <Field label="Foto produk" hint="Bisa pilih beberapa gambar sekaligus (JPG, PNG, WebP, GIF maks 5 MB/file).">
            <div className="space-y-3">
              {(f.imageUrls.length > 0 || pendingPreviews.length > 0) && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {f.imageUrls.map((url, idx) => {
                    const src = resolveApiAssetUrl(url) ?? url;
                    const isPrimary = idx === 0;
                    return (
                      <div
                        key={`${url}-${idx}`}
                        className={`relative overflow-hidden rounded-2xl border bg-muted ${isPrimary ? "ring-2 ring-primary" : ""}`}
                      >
                        <img
                          src={src}
                          alt={`${f.name || "Produk"} ${idx + 1}`}
                          onClick={() => {
                            if (!isPrimary) setPrimaryImage(idx);
                          }}
                          className={`h-32 w-full object-cover ${!isPrimary ? "cursor-pointer" : ""}`}
                        />
                        {isPrimary ? (
                          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-semibold text-primary-foreground shadow-sm">
                            <Star className="h-3 w-3 fill-current" /> Foto utama
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPrimaryImage(idx)}
                            className="absolute bottom-1.5 left-1.5 right-1.5 inline-flex items-center justify-center gap-1 rounded-xl bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground shadow-sm backdrop-blur transition hover:bg-background"
                          >
                            <Star className="h-3 w-3" /> Jadikan utama
                          </button>
                        )}
                        <div className="absolute right-1.5 top-1.5 flex gap-1">
                          <button
                            type="button"
                            title="Hapus foto"
                            onClick={() =>
                              setF((prev) => ({
                                ...prev,
                                imageUrls: prev.imageUrls.filter((_, i) => i !== idx),
                              }))
                            }
                            className="inline-flex items-center justify-center rounded-full bg-background/90 p-1.5 text-destructive shadow-sm backdrop-blur"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {pendingPreviews.map((item) => (
                    <div key={item.id} className="relative overflow-hidden rounded-2xl border bg-muted opacity-75">
                      <img src={item.url} alt="Mengupload..." className="h-32 w-full object-cover" />
                      <div className="absolute inset-0 flex items-center justify-center bg-background/40">
                        <Loader2 className="h-5 w-5 animate-spin text-foreground" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed bg-card px-4 py-4 text-sm font-medium text-muted-foreground transition hover:bg-secondary/40">
                {uploadingImage ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Mengupload {uploadingCount} gambar...
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-4 w-4" />
                    {f.imageUrls.length > 0 ? "Tambah foto produk" : "Upload foto produk"}
                  </>
                )}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  disabled={uploadingImage}
                  className="hidden"
                  onChange={(e) => {
                    void handleImagesChange(e.target.files);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
          </Field>
          <Field label="Nama produk"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></Field>
          <Field label="Deskripsi"><textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={inputCls} /></Field>
          <Field label="Kategori">
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                {db.productCategory.map((c) => (
                  <Chip
                    key={c.id}
                    active={f.categoryIds.includes(c.id)}
                    onClick={() =>
                      setF({
                        ...f,
                        categoryIds: f.categoryIds.includes(c.id)
                          ? f.categoryIds.filter((x) => x !== c.id)
                          : [...f.categoryIds, c.id],
                      })
                    }
                  >
                    {c.name}
                  </Chip>
                ))}
                <button
                  type="button"
                  onClick={() => setShowAddCategory((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed px-3.5 py-2 text-xs font-medium text-muted-foreground transition hover:border-primary hover:text-foreground"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah kategori
                </button>
              </div>
              {showAddCategory && (
                <div className="flex gap-2">
                  <input
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddCategory();
                      }
                    }}
                    placeholder="Nama kategori baru (mis. Hampers)"
                    className={inputCls}
                    disabled={addingCategory}
                  />
                  <Button
                    type="button"
                    className="shrink-0 px-4"
                    disabled={addingCategory}
                    onClick={() => void handleAddCategory()}
                  >
                    {addingCategory ? "..." : "Tambah"}
                  </Button>
                </div>
              )}
            </div>
          </Field>
          <Field label="Tipe produksi">
            <div className="flex gap-2">{(Object.keys(productionTypeLabel) as ProductionType[]).map((k) => <Chip key={k} active={f.productionType === k} onClick={() => setF({ ...f, productionType: k })}>{productionTypeLabel[k]}</Chip>)}</div>
          </Field>
          <Field label="Pemenuhan">
            <div className="flex flex-wrap gap-2">{(Object.keys(fulfillmentLabel) as FulfillmentType[]).map((k) => <Chip key={k} active={f.fulfillmentType === k} onClick={() => setF({ ...f, fulfillmentType: k })}>{fulfillmentLabel[k]}</Chip>)}</div>
          </Field>
          <Field label="Segmen pasar" hint="Pesanan premium dengan budget di bawah total akan masuk review.">
            <div className="flex gap-2">{(Object.keys(segmentLabel) as MarketSegment[]).map((k) => <Chip key={k} active={f.marketSegment === k} onClick={() => setF({ ...f, marketSegment: k })}>{segmentLabel[k]}</Chip>)}</div>
          </Field>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label={`Harga jual (${unitLabel})`}
                hint={f.productionType === "batch" ? "Harga untuk 1 batch produksi." : "Harga untuk 1 pcs / unit produk."}
              >
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={formatThousands(f.basePrice)}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setF({ ...f, basePrice: digits });
                    }}
                    className={`${inputCls} pl-10 pr-24 font-medium tabular-nums`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    / {f.productionType === "batch" ? "batch" : "unit"}
                  </span>
                </div>
              </Field>
              <Field label="Target margin %" hint="Persentase keuntungan dari harga jual (0–99%).">
                <div className="space-y-2">
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={margin}
                      onChange={(e) => setMargin(e.target.value)}
                      className={`${inputCls} pr-9 font-medium tabular-nums`}
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                      %
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[30, 40, 50, 60].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setMargin(String(preset))}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          Number(margin) === preset
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {preset}%
                      </button>
                    ))}
                  </div>
                </div>
              </Field>
            </div>

            <Card className="space-y-3 bg-secondary/50">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Simulasi Harga & Margin ({unitLabel})
                </p>
                {recipe && (
                  <span className="rounded-full bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Resep v{recipe.version}
                  </span>
                )}
              </div>

              {!cost && (
                <Field
                  label={`Simulasi modal / HPP (${unitLabel}, opsional)`}
                  hint="Isi perkiraan modal untuk menghitung harga jual ideal sebelum resep dibuat."
                >
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Contoh: 60.000"
                      value={formatThousands(simulatedHpp)}
                      onChange={(e) => setSimulatedHpp(e.target.value.replace(/\D/g, ""))}
                      className={`${inputCls} pl-10 font-medium tabular-nums`}
                    />
                  </div>
                </Field>
              )}
              {!recipe && ex && (
                <div className="flex items-center gap-2 rounded-xl border border-dashed bg-background/60 px-3 py-2.5 text-xs text-muted-foreground">
                  <span className="flex-1">HPP otomatis dihitung setelah resep dibuat.</span>
                  <Link
                    to="/recipes/form"
                    search={{ productId: ex.id }}
                    className="shrink-0 font-semibold text-accent hover:underline"
                  >
                    Buat resep →
                  </Link>
                </div>
              )}

              {effectiveHpp != null && effectiveHpp > 0 && rec != null ? (
                <div className="space-y-2 border-t pt-2.5">
                  <Row l={cost ? `HPP (resep v${recipe?.version})` : "Modal / HPP simulasi"} v={rupiah(effectiveHpp)} />
                  <Row l={`Harga jual disarankan (margin ${marginNum}%)`} v={rupiah(rec)} bold />
                  {basePriceNum > 0 && (
                    <>
                      <Row
                        l="Estimasi laba kotor"
                        v={`${rupiah(basePriceNum - effectiveHpp)} (${Math.round(((basePriceNum - effectiveHpp) / basePriceNum) * 100)}%)`}
                      />
                      {basePriceNum < rec && (
                        <p className="text-xs text-destructive">
                          Harga jual di bawah rekomendasi untuk target margin {marginNum}%.
                        </p>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setF({ ...f, basePrice: String(rec) })}
                    className="inline-flex items-center rounded-lg bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent/25"
                  >
                    Pakai harga disarankan ({rupiah(rec)})
                  </button>
                </div>
              ) : basePriceNum > 0 && validMargin ? (
                <div className="space-y-2 border-t pt-2.5">
                  <Row l="Harga jual saat ini" v={`${rupiah(basePriceNum)} ${unitLabel}`} />
                  <Row
                    l={`Estimasi laba (${marginNum}%)`}
                    v={rupiah(basePriceNum * (marginNum / 100))}
                    bold
                  />
                  <Row
                    l="Batas maksimal modal / HPP"
                    v={rupiah(basePriceNum * (1 - marginNum / 100))}
                  />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Masukkan harga jual atau simulasi modal/HPP untuk melihat perhitungan keuntungan dan harga disarankan.
                </p>
              )}
            </Card>
          </div>
          {ex && (
            <label className="flex items-center justify-between rounded-xl border bg-card p-4 text-sm font-medium">
              Produk aktif<input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} className="h-5 w-5 accent-[var(--accent)]" />
            </label>
          )}
        </div>
      )}
    </AppShell>
  );
}
