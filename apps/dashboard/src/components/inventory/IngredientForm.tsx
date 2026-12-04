import { useNavigate } from "@tanstack/react-router";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, Field, inputCls } from "@/components/app-shell";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useEstimatePrice } from "@/hooks/use-ai";
import {
  useAddIngredientPrice,
  useCreateIngredient,
  useCreateUomConversion,
  useDeleteUomConversion,
  useIngredient,
  useUomConversions,
  useUoms,
  useUpdateIngredient,
  useUpdateUomConversion,
} from "@/hooks/use-ingredients";
import { uomsApi } from "@/lib/endpoints/ingredients";
import { rupiah } from "@/lib/db/labels";
import { formatThousands, type InventoryFormProps, sanitizeDigits } from "./inventory-form.types";

export function IngredientForm({ id, formId, returnTo, onStatusChange }: InventoryFormProps) {
  const nav = useNavigate();

  const [hydratedId, setHydratedId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [uomId, setUomId] = useState("");
  const [min, setMin] = useState("");
  const [stock, setStock] = useState("");
  const [priceTotal, setPriceTotal] = useState("");
  const [priceQty, setPriceQty] = useState("1");
  const [initialPriceTotal, setInitialPriceTotal] = useState("");
  const [initialPriceQty, setInitialPriceQty] = useState("1");
  const [active, setActive] = useState(true);
  type ConvRow = { key: string; id?: string; toUomId: string; factor: string };
  const [convRows, setConvRows] = useState<ConvRow[]>([]);
  const [convHydratedFor, setConvHydratedFor] = useState<string | undefined>(undefined);
  const [deletedConvIds, setDeletedConvIds] = useState<string[]>([]);
  const [knownUoms, setKnownUoms] = useState<Record<string, { id: string; name: string; symbol: string; type?: string }>>({});
  const [aiNote, setAiNote] = useState<{ note: string; confidence: string; provider: string; sources: { title: string; url: string }[] } | null>(null);

  const allUomsQuery = useUoms({ pageSize: 100 });
  const ingredientQuery = useIngredient(id);
  const conversionsQuery = useUomConversions(id ? { ingredientId: id, pageSize: 100 } : {}, Boolean(id));
  const createMutation = useCreateIngredient();
  const updateMutation = useUpdateIngredient();
  const addPriceMutation = useAddIngredientPrice();
  const createConversionMutation = useCreateUomConversion();
  const updateConversionMutation = useUpdateUomConversion();
  const deleteConversionMutation = useDeleteUomConversion();
  const estimatePriceMutation = useEstimatePrice();

  const allUoms = allUomsQuery.data?.data ?? [];
  useEffect(() => {
    if (allUoms.length === 0) return;
    setKnownUoms((prev) => {
      const next = { ...prev };
      for (const u of allUoms) next[u.id] = { id: u.id, name: u.name, symbol: u.symbol, type: u.type };
      return next;
    });
  }, [allUoms]);
  const ex = ingredientQuery.data;
  const effectiveUomId = uomId || allUoms[0]?.id || "";
  const selectedUom = knownUoms[effectiveUomId] ?? allUoms.find((u) => u.id === effectiveUomId);
  const unitSymbol = selectedUom?.symbol ?? "satuan";
  const weightVolumeUoms = allUoms.filter((u) => u.type === "weight" || u.type === "volume");
  const conversionTargetUoms = allUoms.filter((u) => u.id !== effectiveUomId);
  const existingConversions = conversionsQuery.data?.data ?? [];
  const totalNum = Number(priceTotal);
  const qtyNum = Number(priceQty);
  const perUnitPrice =
    totalNum > 0 && Number.isFinite(qtyNum) && qtyNum > 0 ? totalNum / qtyNum : null;

  useEffect(() => {
    if (!effectiveUomId || knownUoms[effectiveUomId]) return;
    let cancelled = false;
    uomsApi
      .get(effectiveUomId)
      .then((u) => {
        if (!cancelled) setKnownUoms((prev) => ({ ...prev, [u.id]: u }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [effectiveUomId, knownUoms]);

  const loading =
    allUomsQuery.isLoading ||
    (Boolean(id) && (ingredientQuery.isLoading || conversionsQuery.isLoading));
  const saving =
    createMutation.isPending ||
    updateMutation.isPending ||
    addPriceMutation.isPending ||
    createConversionMutation.isPending ||
    updateConversionMutation.isPending ||
    deleteConversionMutation.isPending;

  useEffect(() => {
    onStatusChange({ loading, saving });
  }, [loading, saving, onStatusChange]);

  useEffect(() => {
    if (!id) {
      setHydratedId(undefined);
      setName("");
      setUomId("");
      setMin("");
      setStock("");
      setPriceTotal("");
      setPriceQty("1");
      setInitialPriceTotal("");
      setInitialPriceQty("1");
      setActive(true);
      setConvRows([]);
      setConvHydratedFor(undefined);
      setDeletedConvIds([]);
      setAiNote(null);
      return;
    }
    if (ex && hydratedId !== ex.id) {
      setName(ex.name);
      setUomId(ex.purchaseUomId);
      setMin(ex.minimumStock);
      setActive(ex.isActive);
      const existingPrice = ex.standardReferencePrice != null ? Number(ex.standardReferencePrice) : 0;
      const existingQty = ex.standardPurchaseQty != null ? Number(ex.standardPurchaseQty) : 1;
      const normalizedQty = Number.isFinite(existingQty) && existingQty > 0 ? String(existingQty) : "1";
      const total = existingPrice > 0 ? existingPrice * (Number(normalizedQty) || 1) : 0;
      // Simpan sebagai digit rupiah (tanpa desimal) agar cocok dengan sanitizeDigits/formatThousands.
      const normalizedPrice = total > 0 ? String(Math.round(total)) : "";
      setPriceTotal(normalizedPrice);
      setPriceQty(normalizedQty);
      setInitialPriceTotal(normalizedPrice);
      setInitialPriceQty(normalizedQty);
      setHydratedId(ex.id);
    }
  }, [id, ex, hydratedId]);

  useEffect(() => {
    if (!id) return;
    if (conversionsQuery.isLoading) return;
    if (convHydratedFor === id) return;
    setConvRows(
      existingConversions.map((c) => ({
        key: c.id,
        id: c.id,
        toUomId: c.toUomId,
        factor: String(c.conversionFactor),
      })),
    );
    setDeletedConvIds([]);
    setConvHydratedFor(id);
  }, [id, conversionsQuery.isLoading, convHydratedFor, existingConversions]);

  useEffect(() => {
    const error = allUomsQuery.error ?? ingredientQuery.error;
    if (error) {
      toast.error(error instanceof Error ? error.message : "Gagal memuat bahan");
    }
  }, [allUomsQuery.error, ingredientQuery.error]);

  const handleEstimatePrice = async () => {
    if (!name.trim() || name.trim().length < 2) {
      toast.error("Isi nama bahan dulu (minimal 2 karakter)");
      return;
    }
    try {
      const result = await estimatePriceMutation.mutateAsync({
        type: "ingredient",
        name: name.trim(),
        ...(selectedUom?.symbol ? { uomSymbol: selectedUom.symbol } : {}),
      });
      if (result.type !== "ingredient") {
        toast.error("Respons AI tidak sesuai");
        return;
      }
      setPriceTotal(sanitizeDigits(result.suggestedPriceTotal));
      setPriceQty(String(result.suggestedPriceQty));
      // Match suggested UOM to existing UOM if possible
      const suggested = result.suggestedUomSymbol?.toLowerCase().trim();
      if (suggested) {
        const match = allUoms.find(
          (u) => u.symbol.toLowerCase() === suggested || u.name.toLowerCase() === suggested,
        );
        if (match) setUomId(match.id);
      }
      setAiNote({
        note: result.note,
        confidence: result.confidence,
        provider: result.searchProvider,
        sources: result.sources ?? [],
      });
      toast.success("Estimasi harga diisi dari AI. Cek ulang sebelum simpan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal mengestimasi harga");
    }
  };

  const save = async () => {
    if (!name.trim()) {
      toast.error("Nama wajib diisi");
      return;
    }
    if (!effectiveUomId) {
      toast.error("Satuan beli wajib dipilih");
      return;
    }

    const filledConvRows = convRows.filter((r) => r.factor.trim() !== "");
    const clearedExistingConvIds = convRows
      .filter((r) => r.id && r.factor.trim() === "")
      .map((r) => r.id as string);
    for (const row of filledConvRows) {
      if (!row.toUomId) {
        toast.error("Satuan konversi wajib dipilih");
        return;
      }
      const f = Number(row.factor);
      if (!Number.isFinite(f) || f <= 0) {
        toast.error("Nilai konversi harus lebih dari 0");
        return;
      }
      if (row.toUomId === effectiveUomId) {
        toast.error("Satuan konversi tidak boleh sama dengan satuan beli");
        return;
      }
    }
    const seenTo = new Set<string>();
    for (const row of filledConvRows) {
      if (seenTo.has(row.toUomId)) {
        toast.error("Satuan konversi duplikat. Gunakan satuan yang berbeda per baris.");
        return;
      }
      seenTo.add(row.toUomId);
    }

    try {
      const response = ex
        ? await updateMutation.mutateAsync({
            id: ex.id,
            body: {
              name: name.trim(),
              purchaseUomId: effectiveUomId,
              minimumStock: min || "0",
              isActive: active,
            },
          })
        : await createMutation.mutateAsync({
            name: name.trim(),
            purchaseUomId: effectiveUomId,
            currentStock: stock || "0",
            minimumStock: min || "0",
            isActive: true,
          });

      const total = Number(priceTotal);
      const qty = Number(priceQty);
      const priceChanged = priceTotal !== initialPriceTotal || priceQty !== initialPriceQty;
      if (priceTotal && total > 0 && (!ex || priceChanged)) {
        if (!Number.isFinite(qty) || qty <= 0) {
          toast.error("Jumlah satuan harga harus lebih dari 0");
          return;
        }
        const perUnit = total / qty;
        await addPriceMutation.mutateAsync({
          id: response.id,
          body: { price: String(Number(perUnit.toFixed(6))), purchaseQty: String(qty) },
        });
      }

      // Hapus konversi yang dibuang user / dikosongkan.
      const toDelete = [...new Set([...deletedConvIds, ...clearedExistingConvIds])];
      for (const delId of toDelete) {
        await deleteConversionMutation.mutateAsync(delId);
      }
      // Simpan/update konversi yang diisi.
      for (const row of filledConvRows) {
        const payload = {
          ingredientId: response.id,
          fromUomId: effectiveUomId,
          toUomId: row.toUomId,
          conversionFactor: String(Number(row.factor)),
        };
        if (row.id) {
          await updateConversionMutation.mutateAsync({ id: row.id, body: payload });
        } else {
          await createConversionMutation.mutateAsync(payload);
        }
      }

      toast.success("Bahan disimpan");
      if (returnTo) {
        const sep = returnTo.includes("?") ? "&" : "?";
        nav({ href: `${returnTo}${sep}addedIngredientId=${encodeURIComponent(response.id)}`, replace: true } as never);
      } else {
        nav({ to: "/inventory/$id", params: { id: response.id }, replace: true });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Bahan gagal disimpan");
    }
  };

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-4"
    >
      <Card className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Informasi Bahan
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Identitas dan satuan standar saat membeli bahan baku.
          </p>
        </div>

        <Field label="Nama bahan">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
            placeholder="cth. Keju Cheddar"
          />
        </Field>

        <Field
          label="Satuan beli"
          hint="Satuan kemasan utama saat belanja (otomatis dikonversi saat dipakai di resep)."
        >
          <SearchableSelect
            value={effectiveUomId}
            onChange={setUomId}
            placeholder="Cari satuan..."
            emptyText="Satuan tidak ditemukan"
            options={(() => {
              const list = allUoms.map((u) => ({ value: u.id, label: `${u.name} (${u.symbol})` }));
              if (effectiveUomId && !list.some((o) => o.value === effectiveUomId) && knownUoms[effectiveUomId]) {
                const u = knownUoms[effectiveUomId];
                list.unshift({ value: u.id, label: `${u.name} (${u.symbol})` });
              }
              return list;
            })()}
          />
        </Field>

        <Field
          label={`Konversi per 1 ${unitSymbol} (opsional)`}
          hint="Tambahkan jika bahan ini bisa dipakai dengan takaran/satuan berbeda (mis. 1 pcs = 200 g, 1 sdm = 15 g). Kosongkan baris yang tidak dipakai."
        >
          <div className="space-y-2">
            {convRows.map((row, idx) => (
              <div key={row.key} className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
                <span className="shrink-0 text-sm text-muted-foreground">1 {unitSymbol} =</span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  placeholder="contoh: 200"
                  value={row.factor}
                  onChange={(e) => {
                    const v = e.target.value;
                    setConvRows((prev) => prev.map((r, i) => (i === idx ? { ...r, factor: v } : r)));
                  }}
                  className={`${inputCls} tabular-nums`}
                />
                <SearchableSelect
                  value={row.toUomId}
                  onChange={(val) => setConvRows((prev) => prev.map((r, i) => (i === idx ? { ...r, toUomId: val } : r)))}
                  placeholder="Pilih satuan..."
                  emptyText="Satuan tidak ditemukan"
                  options={conversionTargetUoms.map((u) => ({
                    value: u.id,
                    label: `${u.name} (${u.symbol})`,
                  }))}
                />
                <button
                  type="button"
                  aria-label="Hapus konversi"
                  className="rounded-lg border p-2 text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    setConvRows((prev) => prev.filter((_, i) => i !== idx));
                    if (row.id) setDeletedConvIds((prev) => [...prev, row.id!]);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
              onClick={() => {
                const gram = weightVolumeUoms.find((u) => u.symbol === "g" || u.symbol === "gr");
                const fallback = gram ?? weightVolumeUoms.find((u) => u.id !== effectiveUomId) ?? conversionTargetUoms[0];
                setConvRows((prev) => [
                  ...prev,
                  { key: `new-${Date.now()}-${prev.length}`, toUomId: fallback?.id ?? "", factor: "" },
                ]);
              }}
            >
              <Plus className="h-4 w-4" />
              Tambah konversi
            </button>
          </div>
        </Field>
      </Card>

      <Card className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Harga Beli Standar
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Dipakai sebagai acuan otomatis perhitungan HPP resep.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleEstimatePrice()}
            disabled={estimatePriceMutation.isPending || !name.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {estimatePriceMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {estimatePriceMutation.isPending ? "Mencari..." : "Estimasi AI"}
          </button>
        </div>

        <Field
          label="Harga beli"
          hint={
            ex
              ? "Isi hanya jika ingin mencatat perubahan harga beli terbaru. Harga akan dihitung per 1 satuan."
              : "Contoh: Rp40.000 untuk 20 g, sistem akan menghitung harga per g."
          }
        >
          <div className="space-y-2">
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formatThousands(priceTotal)}
                onChange={(e) => setPriceTotal(sanitizeDigits(e.target.value))}
                className={`${inputCls} pl-10 font-semibold tabular-nums`}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="shrink-0 text-sm text-muted-foreground">untuk</span>
              <div className="relative flex-1">
                <input
                  type="number"
                  step="any"
                  min={0}
                  placeholder="1"
                  value={priceQty}
                  onChange={(e) => setPriceQty(e.target.value)}
                  className={`${inputCls} pr-16 tabular-nums`}
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                  {unitSymbol}
                </span>
              </div>
            </div>

            {perUnitPrice != null && (
              <p className="text-xs text-muted-foreground">
                = <span className="font-semibold text-foreground">{rupiah(perUnitPrice)}</span> / {unitSymbol}
              </p>
            )}
          </div>
        </Field>

        {aiNote && (
          <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Estimasi AI</span>{" "}
              <span className="uppercase">({aiNote.confidence}, {aiNote.provider})</span> — {aiNote.note}
            </p>
            {aiNote.sources.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {aiNote.sources.map((s) => (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    {s.title}
                  </a>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px]">Estimasi saja, cek ulang sebelum menyimpan.</p>
          </div>
        )}
      </Card>

      <Card className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pengaturan Stok
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Kontrol ketersediaan bahan dan batas peringatan restock.
          </p>
        </div>

        {!ex && (
          <Field
            label="Stok awal"
            hint="Jumlah fisik bahan yang sudah tersedia di dapur/gudang saat bahan ini pertama kali dicatat."
          >
            <div className="relative">
              <input
                type="number"
                step="any"
                min={0}
                placeholder="0"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className={`${inputCls} pr-16 tabular-nums`}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                {unitSymbol}
              </span>
            </div>
          </Field>
        )}

        <Field
          label="Stok minimum (batas aman)"
          hint="Sistem akan memberi tanda peringatan menipis jika sisa stok turun menyentuh atau di bawah angka ini."
        >
          <div className="relative">
            <input
              type="number"
              step="any"
              min={0}
              placeholder="0"
              value={min}
              onChange={(e) => setMin(e.target.value)}
              className={`${inputCls} pr-16 tabular-nums`}
            />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
              {unitSymbol}
            </span>
          </div>
        </Field>
      </Card>

      {ex && (
        <label className="flex items-center justify-between rounded-xl border bg-card p-4">
          <span>
            <span className="block text-sm font-semibold">Bahan aktif</span>
            <span className="text-xs text-muted-foreground">
              Nonaktifkan jika bahan sudah tidak digunakan di dapur
            </span>
          </span>
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-5 w-5 accent-[var(--accent)]"
          />
        </label>
      )}
    </form>
  );
}
