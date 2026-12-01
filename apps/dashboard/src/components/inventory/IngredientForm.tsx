import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, Field, inputCls } from "@/components/app-shell";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  useAddIngredientPrice,
  useCreateIngredient,
  useIngredient,
  useUoms,
  useUpdateIngredient,
} from "@/hooks/use-ingredients";
import { uomsApi } from "@/lib/endpoints/ingredients";
import { formatThousands, type InventoryFormProps, sanitizeDigits } from "./inventory-form.types";

export function IngredientForm({ id, formId, returnTo, onStatusChange }: InventoryFormProps) {
  const nav = useNavigate();

  const [hydratedId, setHydratedId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [uomId, setUomId] = useState("");
  const [min, setMin] = useState("");
  const [stock, setStock] = useState("");
  const [price, setPrice] = useState("");
  const [active, setActive] = useState(true);
  const [uomQ, setUomQ] = useState("");
  const [knownUoms, setKnownUoms] = useState<Record<string, { id: string; name: string; symbol: string }>>({});

  const uomsQuery = useUoms({ q: uomQ || undefined, pageSize: 5 });
  const ingredientQuery = useIngredient(id);
  const createMutation = useCreateIngredient();
  const updateMutation = useUpdateIngredient();
  const addPriceMutation = useAddIngredientPrice();

  const uoms = uomsQuery.data?.data ?? [];
  useEffect(() => {
    if (uoms.length === 0) return;
    setKnownUoms((prev) => {
      const next = { ...prev };
      for (const u of uoms) next[u.id] = { id: u.id, name: u.name, symbol: u.symbol };
      return next;
    });
  }, [uoms]);
  const ex = ingredientQuery.data;
  const effectiveUomId = uomId || uoms[0]?.id || "";
  const selectedUom = knownUoms[effectiveUomId] ?? uoms.find((u) => u.id === effectiveUomId);
  const unitSymbol = selectedUom?.symbol ?? "satuan";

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

  const loading = uomsQuery.isLoading || (Boolean(id) && ingredientQuery.isLoading);
  const saving = createMutation.isPending || updateMutation.isPending || addPriceMutation.isPending;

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
      setPrice("");
      setActive(true);
      return;
    }
    if (ex && hydratedId !== ex.id) {
      setName(ex.name);
      setUomId(ex.purchaseUomId);
      setMin(ex.minimumStock);
      setActive(ex.isActive);
      setHydratedId(ex.id);
    }
  }, [id, ex, hydratedId]);

  useEffect(() => {
    const error = uomsQuery.error ?? ingredientQuery.error;
    if (error) {
      toast.error(error instanceof Error ? error.message : "Gagal memuat bahan");
    }
  }, [uomsQuery.error, ingredientQuery.error]);

  const save = async () => {
    if (!name.trim()) {
      toast.error("Nama wajib diisi");
      return;
    }
    if (!effectiveUomId) {
      toast.error("Satuan beli wajib dipilih");
      return;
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

      if (price && Number(price) > 0) {
        await addPriceMutation.mutateAsync({
          id: response.id,
          body: { price },
        });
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
              const list = uoms.map((u) => ({ value: u.id, label: `${u.name} (${u.symbol})` }));
              if (effectiveUomId && !list.some((o) => o.value === effectiveUomId) && knownUoms[effectiveUomId]) {
                const u = knownUoms[effectiveUomId];
                list.unshift({ value: u.id, label: `${u.name} (${u.symbol})` });
              }
              return list;
            })()}
            onSearch={setUomQ}
            isSearching={uomsQuery.isLoading}
            disableClientFilter
          />
        </Field>
      </Card>

      <Card className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Harga Beli Standar
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Dipakai sebagai acuan otomatis perhitungan HPP resep.
          </p>
        </div>

        <Field
          label={`Harga per ${unitSymbol}`}
          hint={
            ex
              ? "Isi hanya jika ingin mencatat perubahan harga beli terbaru."
              : "Masukkan harga beli untuk 1 satuan penuh."
          }
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
              Rp
            </span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={formatThousands(price)}
              onChange={(e) => setPrice(sanitizeDigits(e.target.value))}
              className={`${inputCls} pl-10 pr-20 font-semibold tabular-nums`}
            />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
              / {unitSymbol}
            </span>
          </div>
        </Field>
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
