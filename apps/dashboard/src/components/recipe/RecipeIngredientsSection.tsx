import { Link } from "@tanstack/react-router";
import { Eye, EyeOff, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, SectionTitle, inputCls } from "@/components/app-shell";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useIngredients, useUoms } from "@/hooks/use-ingredients";
import { ingredientsApi } from "@/lib/endpoints/ingredients";
import { uid } from "@/lib/db/logic";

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
  high: { label: "Akurasi tinggi", cls: "bg-emerald-100 text-emerald-800" },
  medium: { label: "Cek ulang", cls: "bg-amber-100 text-amber-800" },
  low: { label: "Perlu dicek", cls: "bg-rose-100 text-rose-800" },
};

const compactInputCls = `${inputCls} h-9 py-1.5 text-sm`;
const microLabelCls = "mb-1 block text-[11px] font-medium text-muted-foreground";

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
    const first = ingredients[0];
    onChange([
      ...ings,
      {
        key: uid("l"),
        ingredientId: first?.id ?? "",
        quantity: "",
        uomId: first?.id ? defaultUomId(first.id) : (uoms[0]?.id ?? ""),
        notes: "",
      },
    ]);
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
    <>
      <SectionTitle
        action={
          <div className="flex items-center gap-2.5">
            {ings.length > 0 && (
              <button
                type="button"
                onClick={() => setCompactMode((v) => !v)}
                className="flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {compactMode ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {compactMode ? "Detail" : "Ringkas"}
              </button>
            )}
            <Link
              to="/inventory/form"
              search={{ type: "ingredient", ...(returnTo ? { returnTo } : {}) }}
              className="flex items-center gap-1 text-sm font-medium text-accent"
            >
              <Plus className="h-4 w-4" />
              Bahan baru
            </Link>
            <button
              type="button"
              onClick={addExistingLine}
              disabled={ingredientsQuery.isLoading}
              className="flex items-center gap-1 text-sm font-medium text-accent disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Bahan
            </button>
          </div>
        }
      >
        Bahan{" "}
        {ings.length > 0 && (
          <span className="text-sm font-normal text-muted-foreground">({ings.length})</span>
        )}
      </SectionTitle>

      <div className="-mt-2 space-y-2.5">
        {ings.length === 0 && <p className="text-sm text-muted-foreground">Belum ada bahan.</p>}
        {ings.map((l) => {
          const isAiNew = Boolean(l.isNew || (!l.ingredientId && l.ingredientName));
          const conf = l.aiConfidence ? CONFIDENCE_META[l.aiConfidence] : null;

          return (
            <Card key={l.key} className="space-y-2.5 p-3">
              {/* Header badge AI jika item baru */}
              {isAiNew && (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                      <Sparkles className="h-3 w-3" />
                      Bahan baru (AI)
                    </span>
                    {conf && (
                      <span className={`rounded-full px-2 py-0.5 font-medium ${conf.cls}`}>
                        {conf.label}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onChange(ings.filter((x) => x.key !== l.key))}
                    aria-label="Hapus bahan"
                    className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Baris 1: Nama Bahan */}
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <label className={microLabelCls}>Nama Bahan</label>
                  {isAiNew ? (
                    <input
                      value={l.ingredientName ?? ""}
                      onChange={(e) => updateLine(l.key, { ingredientName: e.target.value })}
                      placeholder="Nama bahan baru"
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
                {!isAiNew && (
                  <button
                    type="button"
                    onClick={() => onChange(ings.filter((x) => x.key !== l.key))}
                    aria-label="Hapus bahan"
                    className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Baris 2: Takaran & Satuan */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={microLabelCls}>Takaran</label>
                  <input
                    type="number"
                    placeholder="0"
                    value={l.quantity}
                    onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                    className={compactInputCls}
                  />
                </div>
                <div>
                  <label className={microLabelCls}>Satuan</label>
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
                    options={(isAiNew ? uoms : compatibleUoms(l.ingredientId)).map((u: any) => ({
                      value: u.id,
                      label: `${u.name} (${u.symbol})`,
                    }))}
                  />
                </div>
              </div>

              {/* Baris 3: Harga Referensi & Catatan sejajar (disembunyikan saat Mode Ringkas) */}
              {!compactMode &&
                (l.isNew ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={microLabelCls}>Est. Harga Beli (kemasan)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="Rp 0"
                          value={formatRupiah(l.standardReferencePrice)}
                          onChange={(e) =>
                            updateLine(l.key, { standardReferencePrice: parseRupiahInput(e.target.value) })
                          }
                          className={compactInputCls}
                        />
                      </div>
                      <div>
                        <label className={microLabelCls}>
                          Isi kemasan ({l.purchaseUomSymbol || l.uomSymbol || "satuan"})
                        </label>
                        <input
                          type="number"
                          min="0.001"
                          step="any"
                          value={l.standardPurchaseQty ?? "1"}
                          onChange={(e) => updateLine(l.key, { standardPurchaseQty: e.target.value })}
                          className={compactInputCls}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={microLabelCls}>Catatan / Grup</label>
                      <input
                        placeholder="Misal: Bahan A"
                        value={l.notes}
                        onChange={(e) => updateLine(l.key, { notes: e.target.value })}
                        className={compactInputCls}
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className={microLabelCls}>Catatan (opsional)</label>
                    <input
                      placeholder="Misal: Bahan A, suhu ruang"
                      value={l.notes}
                      onChange={(e) => updateLine(l.key, { notes: e.target.value })}
                      className={compactInputCls}
                    />
                  </div>
                ))}

              {/* Blok Konversi UOM jika ada */}
              {!compactMode && l.uomConversion && (
                <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/80 p-2.5 text-xs text-blue-900">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-medium">Konversi Satuan (AI)</span>
                    {l.uomConversion.confidence && (
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium">
                        {CONFIDENCE_META[l.uomConversion.confidence]?.label ??
                          l.uomConversion.confidence}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="whitespace-nowrap">
                      1 {l.uomConversion.fromUomSymbol || l.uomSymbol || "satuan"} =
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={l.uomConversion.factor}
                      onChange={(e) =>
                        updateLine(l.key, {
                          uomConversion: { ...l.uomConversion!, factor: e.target.value },
                        } as any)
                      }
                      className={`${inputCls} h-8 py-1 text-xs`}
                    />
                    <span className="whitespace-nowrap">
                      {l.uomConversion.toUomSymbol || "satuan beli"}
                    </span>
                  </div>
                  {l.uomConversion.note && (
                    <p className="text-[11px] text-blue-800">{l.uomConversion.note}</p>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
