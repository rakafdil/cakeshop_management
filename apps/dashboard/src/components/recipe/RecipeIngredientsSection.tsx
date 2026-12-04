import { Link } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, SectionTitle, inputCls } from "@/components/app-shell";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useIngredients, useUoms } from "@/hooks/use-ingredients";
import { ingredientsApi } from "@/lib/endpoints/ingredients";
import { uid } from "@/lib/db/logic";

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
};

interface RecipeIngredientsSectionProps {
  ings: IngLine[];
  onChange: (next: IngLine[]) => void;
  returnTo?: string;
  onResolvedIngredients?: (byId: Record<string, any>) => void;
}

export function RecipeIngredientsSection({ ings, onChange, returnTo, onResolvedIngredients }: RecipeIngredientsSectionProps) {
  const [ingredientQ, setIngredientQ] = useState("");
  const [knownIngredients, setKnownIngredients] = useState<Record<string, any>>({});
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

  const allKnownIngredients = useMemo(() => Object.values(knownIngredients), [knownIngredients]);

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
      const ing = knownIngredients[l.ingredientId] ?? ingredients.find((i) => i.id === l.ingredientId);
      const preferred = ing?.purchaseUomId && compat.some((u) => u.id === ing.purchaseUomId) ? ing.purchaseUomId : compat[0]!.id;
      return { ...l, uomId: preferred };
    });
    if (changed) onChange(next);
  }, [ings, ingredients, uoms, knownIngredients, onChange]);

  const defaultUomId = (ingredientId: string) => {
    const ing = knownIngredients[ingredientId] ?? ingredients.find((i) => i.id === ingredientId);
    const compat = compatibleUoms(ingredientId);
    if (ing?.purchaseUomId && compat.some((u) => u.id === ing.purchaseUomId)) return ing.purchaseUomId;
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

  const ingredientOptions = (() => {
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
  })();

  return (
    <>
      <SectionTitle
        action={
          <div className="flex items-center gap-3">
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
        Bahan
      </SectionTitle>

      <div className="-mt-2 space-y-2.5">
        {ings.length === 0 && <p className="text-sm text-muted-foreground">Belum ada bahan.</p>}
        {ings.map((l) => (
          <Card key={l.key} className="space-y-2.5 p-3">
            <div className="flex gap-2">
              <div className="flex-1 space-y-1">
                {l.isNew || (!l.ingredientId && l.ingredientName) ? (
                  <>
                    <input
                      value={l.ingredientName ?? ""}
                      onChange={(e) => updateLine(l.key, { ingredientName: e.target.value })}
                      placeholder="Nama bahan baru"
                      className={inputCls}
                    />
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-amber-700">
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium">Baru dari scan/AI</span>
                      {l.aiConfidence && <span>confidence: {l.aiConfidence}</span>}
                    </div>
                  </>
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
              <button
                type="button"
                onClick={() => onChange(ings.filter((x) => x.key !== l.key))}
                className="px-2"
              >
                <Trash2 className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                placeholder="Jumlah"
                value={l.quantity}
                onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                className={`${inputCls} flex-1`}
              />
              <div className="flex-1">
                <SearchableSelect
                  value={l.uomId}
                  onChange={(value) => {
                    const sym = uoms.find((u: any) => u.id === value)?.symbol;
                    updateLine(l.key, { uomId: value, ...(sym ? { uomSymbol: sym } : {}) } as any);
                  }}
                  placeholder="Cari satuan..."
                  emptyText="Satuan tidak ditemukan"
                  options={(l.isNew || (!l.ingredientId && l.ingredientName) ? uoms : compatibleUoms(l.ingredientId)).map((u: any) => ({
                    value: u.id,
                    label: `${u.name} (${u.symbol})`,
                  }))}
                />
              </div>
            </div>
            {l.isNew && (
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Harga referensi (estimasi AI, bisa diedit)"
                value={l.standardReferencePrice ?? ""}
                onChange={(e) => updateLine(l.key, { standardReferencePrice: e.target.value } as any)}
                className={inputCls}
              />
            )}
            <input
              placeholder="Catatan (opsional)"
              value={l.notes}
              onChange={(e) => updateLine(l.key, { notes: e.target.value })}
              className={inputCls}
            />
          </Card>
        ))}
      </div>
    </>
  );
}
  