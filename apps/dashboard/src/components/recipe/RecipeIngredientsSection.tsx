import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  PackagePlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Card, SectionTitle, inputCls } from "@/components/app-shell";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useIngredients, useUoms } from "@/hooks/use-ingredients";
import { ingredientsApi } from "@/lib/endpoints/ingredients";
import { uid } from "@/lib/db/logic";
import { qtyFmt, rupiah } from "@/lib/db/labels";

export type IngLineConversion = {
  fromUomId?: string;
  fromUomSymbol?: string;
  toUomId?: string;
  toUomSymbol?: string;
  factor: string;
  confidence?: "high" | "medium" | "low";
  note?: string;
};

export type IngLine = {
  key: string;
  ingredientId: string;
  ingredientName?: string;
  quantity: string;
  uomId: string;
  uomSymbol?: string;
  notes: string;
  isNew?: boolean;
  aiConfidence?: "high" | "medium" | "low";
  standardReferencePrice?: string;
  standardPurchaseQty?: string;
  purchaseUomId?: string;
  purchaseUomSymbol?: string;
  uomConversion?: IngLineConversion;
};

interface RecipeIngredientsSectionProps {
  ings: IngLine[];
  onChange: (next: IngLine[]) => void;
  returnTo?: string;
  onResolvedIngredients?: (byId: Record<string, any>) => void;
}

const CONFIDENCE_META: Record<"high" | "medium" | "low", { label: string; cls: string }> = {
  high: {
    label: "Akurasi tinggi",
    cls: "bg-emerald-500/10 text-emerald-700 ring-1 ring-inset ring-emerald-500/20",
  },
  medium: {
    label: "Cek ulang",
    cls: "bg-amber-500/10 text-amber-700 ring-1 ring-inset ring-amber-500/20",
  },
  low: {
    label: "Perlu dicek",
    cls: "bg-rose-500/10 text-rose-700 ring-1 ring-inset ring-rose-500/20",
  },
};

const compactInputCls = `${inputCls} text-sm`;
const microLabelCls = "mb-1 block text-[11px] font-medium tracking-tight text-muted-foreground";

function formatRupiah(value: string | number | undefined): string {
  if (value === undefined || value === null || value === "") return "";
  const raw = String(value).replace(/[^\d]/g, "");
  if (!raw) return "";
  const n = Number(raw);
  if (!Number.isFinite(n)) return "";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function parseRupiahInput(value: string): string {
  const digits = value.replace(/[^\d]/g, "");
  if (!digits) return "";
  return String(Number(digits));
}

export function RecipeIngredientsSection({
  ings,
  onChange,
  returnTo,
  onResolvedIngredients,
}: RecipeIngredientsSectionProps) {
  const [ingredientQ, setIngredientQ] = useState("");
  const [knownIngredients, setKnownIngredients] = useState<Record<string, any>>({});
  const [compactMode, setCompactMode] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(true);
  const pendingScrollKeyRef = useRef<string | null>(null);

  const ingredientsQuery = useIngredients({ pageSize: 5, q: ingredientQ || undefined });
  const uomsQuery = useUoms();

  const ingredients = ingredientsQuery.data?.data ?? [];
  const uoms = uomsQuery.data?.data ?? [];

  useEffect(() => {
    if (ingredients.length === 0) return;
    setKnownIngredients((prev) => {
      const next = { ...prev };
      for (const i of ingredients) next[i.id] = i;
      return next;
    });
  }, [ingredients]);

  useEffect(() => {
    onResolvedIngredients?.(knownIngredients);
  }, [knownIngredients, onResolvedIngredients]);

  useEffect(() => {
    const missing = ings.map((l) => l.ingredientId).filter((id) => id && !knownIngredients[id]);
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(missing.map((id) => ingredientsApi.get(id).catch(() => null))).then((rows) => {
      if (cancelled) return;
      setKnownIngredients((prev) => {
        const next = { ...prev };
        for (const row of rows) if (row) next[row.id] = row;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [ings, knownIngredients]);

  useEffect(() => {
    const error = ingredientsQuery.error ?? uomsQuery.error;
    if (error) {
      toast.error(error instanceof Error ? error.message : "Gagal memuat daftar bahan");
    }
  }, [ingredientsQuery.error, uomsQuery.error]);

  const compatibleUoms = (ingredientId: string) => {
    const ing = knownIngredients[ingredientId] ?? ingredients.find((i) => i.id === ingredientId);
    const type = uoms.find((u) => u.id === ing?.purchaseUomId)?.type;
    if (!type) return uoms;
    return uoms.filter((u) => u.type === type);
  };

  useEffect(() => {
    let changed = false;
    const next = ings.map((l) => {
      if (!l.ingredientId) return l;
      const compat = compatibleUoms(l.ingredientId);
      if (compat.length === 0) return l;
      if (compat.some((u) => u.id === l.uomId)) return l;
      changed = true;
      const ing =
        knownIngredients[l.ingredientId] ?? ingredients.find((i) => i.id === l.ingredientId);
      const preferred =
        ing?.purchaseUomId && compat.some((u) => u.id === ing.purchaseUomId)
          ? ing.purchaseUomId
          : compat[0]!.id;
      return { ...l, uomId: preferred };
    });
    if (changed) onChange(next);
  }, [ings, ingredients, uoms, knownIngredients, onChange]);

  const defaultUomId = (ingredientId: string) => {
    const ing = knownIngredients[ingredientId] ?? ingredients.find((i) => i.id === ingredientId);
    const compat = compatibleUoms(ingredientId);
    if (ing?.purchaseUomId && compat.some((u) => u.id === ing.purchaseUomId))
      return ing.purchaseUomId;
    return compat[0]?.id ?? uoms[0]?.id ?? "";
  };

  const addExistingLine = () => {
    setSectionOpen(true);
    const first = ingredients[0];
    const newLine = {
      key: uid("l"),
      ingredientId: first?.id ?? "",
      quantity: "",
      uomId: first?.id ? defaultUomId(first.id) : (uoms[0]?.id ?? ""),
      notes: "",
    };
    pendingScrollKeyRef.current = newLine.key;
    onChange([...ings, newLine]);
  };

  useEffect(() => {
    const key = pendingScrollKeyRef.current;
    if (!key || !ings.some((line) => line.key === key)) return;
    const target = document.getElementById(`ingredient-line-${key}`);
    if (!target) return;
    pendingScrollKeyRef.current = null;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [ings]);

  const removeLine = (key: string) => {
    onChange(ings.filter((x) => x.key !== key));
  };

  const updateLine = (key: string, patch: Partial<IngLine>) => {
    onChange(ings.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const ingredientOptions = useMemo(() => {
    const base = ingredients.map((i) => {
      const purchaseUom = uoms.find((u) => u.id === i.purchaseUomId);
      return {
        value: i.id,
        label: i.name,
        ...(purchaseUom ? { sublabel: `Stok: ${i.currentStock} ${purchaseUom.symbol}` } : {}),
      };
    });
    for (const line of ings) {
      if (!line.ingredientId || base.some((o) => o.value === line.ingredientId)) continue;
      const i = knownIngredients[line.ingredientId];
      if (!i) continue;
      const purchaseUom = uoms.find((u) => u.id === i.purchaseUomId);
      base.unshift({
        value: i.id,
        label: i.name,
        ...(purchaseUom ? { sublabel: `Stok: ${i.currentStock} ${purchaseUom.symbol}` } : {}),
      });
    }
    return base;
  }, [ingredients, uoms, ings, knownIngredients]);

  return (
    <Collapsible open={sectionOpen} onOpenChange={setSectionOpen}>
      <section className="space-y-3">
        <SectionTitle
          action={
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {ings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCompactMode((v) => !v)}
                  title={compactMode ? "Tampilkan detail bahan" : "Tampilkan mode ringkas"}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {compactMode ? (
                    <>
                      <ChevronsUpDown className="h-3.5 w-3.5" />
                      <span>Detail</span>
                    </>
                  ) : (
                    <>
                      <ChevronsDownUp className="h-3.5 w-3.5" />
                      <span>Ringkas</span>
                    </>
                  )}
                </button>
              )}

              <Link
                to="/inventory/form"
                search={{ type: "ingredient", ...(returnTo ? { returnTo } : {}) }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <PackagePlus className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Bahan baru</span>
              </Link>

              <button
                type="button"
                onClick={addExistingLine}
                disabled={ingredientsQuery.isLoading}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-medium text-accent-foreground shadow-xs transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Bahan</span>
              </button>
            </div>
          }
        >
          <span className="inline-flex items-center gap-2">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                title={sectionOpen ? "Sembunyikan bagian bahan" : "Tampilkan bagian bahan"}
                aria-label={sectionOpen ? "Sembunyikan bagian bahan" : "Tampilkan bagian bahan"}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${sectionOpen ? "rotate-180" : ""}`}
                />
              </button>
            </CollapsibleTrigger>
            <span>Bahan</span>
            {ings.length > 0 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {ings.length}
              </span>
            )}
          </span>
        </SectionTitle>

        <CollapsibleContent className="space-y-3">
          {ings.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-7 text-center">
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UtensilsCrossed className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-foreground">Belum ada bahan di resep ini</p>
              <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
                Pilih bahan dari stok inventori atau buat bahan baru terlebih dahulu.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={addExistingLine}
                  disabled={ingredientsQuery.isLoading}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Bahan
                </button>
                <Link
                  to="/inventory/form"
                  search={{ type: "ingredient", ...(returnTo ? { returnTo } : {}) }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <PackagePlus className="h-3.5 w-3.5 text-muted-foreground" />
                  Buat Bahan Baru
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {ings.map((l, idx) => {
                const isAiNew = Boolean(l.isNew || (!l.ingredientId && l.ingredientName));
                const conf = l.aiConfidence ? CONFIDENCE_META[l.aiConfidence] : null;
                const ingredient = l.ingredientId
                  ? (knownIngredients[l.ingredientId] ??
                    ingredients.find((i) => i.id === l.ingredientId))
                  : undefined;
                const purchaseUom = uoms.find((u) => u.id === ingredient?.purchaseUomId);
                const purchaseQtyValue = Number(ingredient?.standardPurchaseQty);
                const purchaseQty =
                  Number.isFinite(purchaseQtyValue) && purchaseQtyValue > 0 ? purchaseQtyValue : 1;
                const standardPrice = Number(ingredient?.standardReferencePrice) || 0;
                const currentStock = Number(ingredient?.currentStock) || 0;
                const minimumStock = Number(ingredient?.minimumStock) || 0;
                const isLowStock = minimumStock > 0 && currentStock < minimumStock;

                return (
                  <Card
                    key={l.key}
                    className={`space-y-2.5 p-3 transition-colors ${
                      isAiNew ? "border-amber-300/80 bg-amber-50/20" : ""
                    }`}
                  >
                    {/* Header Kartu Konsisten: Nomor Urut + Status Badge + Aksi Kanan Atas */}
                    <div
                      id={`ingredient-line-${l.key}`}
                      className="flex items-center justify-between gap-2 border-b border-border/60 pb-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">
                          #{idx + 1}
                        </span>

                        {isAiNew && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            <Sparkles className="h-3 w-3" />
                            Bahan baru (AI)
                          </span>
                        )}

                        {conf && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${conf.cls}`}
                          >
                            {conf.label}
                          </span>
                        )}

                        {!isAiNew && isLowStock && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                            <AlertTriangle className="h-3 w-3" />
                            Stok menipis
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {!isAiNew && l.ingredientId && (
                          <Link
                            to="/inventory/form"
                            search={{
                              id: l.ingredientId,
                              type: "ingredient",
                              ...(returnTo ? { returnTo } : {}),
                            }}
                            title={`Edit master bahan ${ingredient?.name ?? ""}`}
                            aria-label={`Edit bahan ${ingredient?.name ?? ""}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => removeLine(l.key)}
                          title="Hapus baris bahan"
                          aria-label="Hapus bahan"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Baris 1: Nama Bahan */}
                    <div>
                      {!compactMode && <label className={microLabelCls}>Nama Bahan</label>}
                      {isAiNew ? (
                        <input
                          value={l.ingredientName ?? ""}
                          onChange={(e) => updateLine(l.key, { ingredientName: e.target.value })}
                          placeholder="Nama bahan baru..."
                          className={compactInputCls}
                        />
                      ) : (
                        <SearchableSelect
                          value={l.ingredientId}
                          options={ingredientOptions}
                          placeholder="Cari nama bahan..."
                          emptyText="Bahan tidak ditemukan"
                          onSearch={setIngredientQ}
                          isSearching={ingredientsQuery.isLoading}
                          disableClientFilter
                          onChange={(nextIngredientId) =>
                            updateLine(l.key, {
                              ingredientId: nextIngredientId,
                              uomId: defaultUomId(nextIngredientId) || l.uomId,
                            })
                          }
                        />
                      )}
                    </div>

                    {/* Strip Info Harga & Stok (Disembunyikan saat Mode Ringkas) */}
                    {!compactMode && ingredient && (
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs">
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <span>Harga:</span>
                          <span className="font-medium text-foreground">
                            {standardPrice > 0
                              ? `${rupiah(standardPrice)}/${purchaseUom?.symbol ?? "satuan"}`
                              : "Belum diatur"}
                          </span>
                          {standardPrice > 0 && purchaseQty > 1 && (
                            <span className="text-[11px] text-muted-foreground">
                              ({rupiah(standardPrice * purchaseQty)}/{qtyFmt(purchaseQty)}{" "}
                              {purchaseUom?.symbol ?? ""})
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <span>Stok:</span>
                          <span
                            className={`font-medium ${isLowStock ? "text-destructive" : "text-foreground"}`}
                          >
                            {qtyFmt(currentStock)} {purchaseUom?.symbol ?? ""}
                          </span>
                          {minimumStock > 0 && (
                            <span className="text-[11px] text-muted-foreground">
                              (min {qtyFmt(minimumStock)})
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Baris 2: Takaran, Satuan, dan Catatan (Responsif Mobile -> Desktop) */}
                    <div className="grid grid-cols-12 gap-2">
                      <div className={compactMode ? "col-span-5" : "col-span-5 sm:col-span-3"}>
                        {!compactMode && <label className={microLabelCls}>Takaran</label>}
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          placeholder="0"
                          value={l.quantity}
                          onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                          className={compactInputCls}
                        />
                      </div>

                      <div className={compactMode ? "col-span-7" : "col-span-7 sm:col-span-4"}>
                        {!compactMode && <label className={microLabelCls}>Satuan</label>}
                        <SearchableSelect
                          value={l.uomId}
                          onChange={(value) => {
                            const sym = uoms.find((u: any) => u.id === value)?.symbol;
                            const conv = l.uomConversion
                              ? {
                                  ...l.uomConversion,
                                  fromUomId: value,
                                  ...(sym ? { fromUomSymbol: sym } : {}),
                                }
                              : undefined;
                            updateLine(l.key, {
                              uomId: value,
                              ...(sym ? { uomSymbol: sym } : {}),
                              ...(conv ? { uomConversion: conv } : {}),
                            } as any);
                          }}
                          placeholder="Satuan..."
                          emptyText="Satuan tidak ditemukan"
                          options={(isAiNew ? uoms : compatibleUoms(l.ingredientId)).map(
                            (u: any) => ({
                              value: u.id,
                              label: `${u.name} (${u.symbol})`,
                            }),
                          )}
                        />
                      </div>

                      {!compactMode && !isAiNew && (
                        <div className="col-span-12 sm:col-span-5">
                          <label className={microLabelCls}>Catatan (opsional)</label>
                          <input
                            placeholder="Misal: suhu ruang, ayak dulu"
                            value={l.notes}
                            onChange={(e) => updateLine(l.key, { notes: e.target.value })}
                            className={compactInputCls}
                          />
                        </div>
                      )}
                    </div>

                    {/* Baris Tambahan untuk Bahan Baru (AI) */}
                    {!compactMode && isAiNew && (
                      <div className="grid grid-cols-12 gap-2 pt-0.5">
                        <div className="col-span-6 sm:col-span-4">
                          <label className={microLabelCls}>Est. Harga Beli</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="Rp 0"
                            value={formatRupiah(l.standardReferencePrice)}
                            onChange={(e) =>
                              updateLine(l.key, {
                                standardReferencePrice: parseRupiahInput(e.target.value),
                              })
                            }
                            className={compactInputCls}
                          />
                        </div>

                        <div className="col-span-6 sm:col-span-4">
                          <label className={microLabelCls}>
                            Isi Kemasan ({l.purchaseUomSymbol || l.uomSymbol || "satuan"})
                          </label>
                          <input
                            type="number"
                            min="0.001"
                            step="any"
                            inputMode="decimal"
                            placeholder="1"
                            value={l.standardPurchaseQty ?? ""}
                            onChange={(e) =>
                              updateLine(l.key, { standardPurchaseQty: e.target.value })
                            }
                            className={compactInputCls}
                          />
                        </div>

                        <div className="col-span-12 sm:col-span-4">
                          <label className={microLabelCls}>Catatan / Grup</label>
                          <input
                            placeholder="Misal: Bahan A"
                            value={l.notes}
                            onChange={(e) => updateLine(l.key, { notes: e.target.value })}
                            className={compactInputCls}
                          />
                        </div>
                      </div>
                    )}

                    {/* Blok Konversi UOM (AI) */}
                    {!compactMode && l.uomConversion && (
                      <div className="space-y-1.5 rounded-lg border border-blue-200/80 bg-blue-50/70 p-2.5 text-xs text-blue-950">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 font-medium text-blue-900">
                            <ArrowRightLeft className="h-3.5 w-3.5 text-blue-600" />
                            Konversi Satuan (AI)
                          </span>
                          {l.uomConversion.confidence && (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-800">
                              {CONFIDENCE_META[l.uomConversion.confidence]?.label ??
                                l.uomConversion.confidence}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                          <span className="whitespace-nowrap text-blue-900">
                            1 {l.uomConversion.fromUomSymbol || l.uomSymbol || "satuan"} =
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={l.uomConversion.factor}
                            onChange={(e) =>
                              updateLine(l.key, {
                                uomConversion: { ...l.uomConversion!, factor: e.target.value },
                              } as any)
                            }
                            className={`${inputCls} h-8 min-w-[84px] flex-1 bg-white py-1 text-xs`}
                          />
                          <span className="whitespace-nowrap font-medium text-blue-900">
                            {l.uomConversion.toUomSymbol || "satuan beli"}
                          </span>
                        </div>

                        {l.uomConversion.note && (
                          <p className="text-[11px] leading-relaxed text-blue-800/90">
                            {l.uomConversion.note}
                          </p>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}

              {/* Tombol Tambah Cepat di Bawah Daftar */}
              <button
                type="button"
                onClick={addExistingLine}
                disabled={ingredientsQuery.isLoading}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-accent hover:bg-accent/5 hover:text-accent disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah baris bahan
              </button>
            </div>
          )}
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
