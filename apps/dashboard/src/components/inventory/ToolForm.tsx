import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, Field, inputCls } from "@/components/app-shell";
import { useCreateTool, useTool, useUpdateTool } from "@/hooks/use-tools";
import { formatThousands, type InventoryFormProps, sanitizeDigits } from "./inventory-form.types";

export function ToolForm({ id, formId, returnTo, onStatusChange }: InventoryFormProps) {
  const nav = useNavigate();

  const [hydratedId, setHydratedId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [purchaseCost, setPurchaseCost] = useState("");
  const [usefulLife, setUsefulLife] = useState("");

  const toolQuery = useTool(id);
  const createMutation = useCreateTool();
  const updateMutation = useUpdateTool();

  const ex = toolQuery.data;
  const loading = Boolean(id) && toolQuery.isLoading;
  const saving = createMutation.isPending || updateMutation.isPending;

  useEffect(() => {
    onStatusChange({ loading, saving });
  }, [loading, saving, onStatusChange]);

  useEffect(() => {
    if (!id) {
      setHydratedId(undefined);
      setName("");
      setPurchaseCost("");
      setUsefulLife("");
      return;
    }
    if (ex && hydratedId !== ex.id) {
      setName(ex.name);
      setPurchaseCost(sanitizeDigits(ex.purchaseCost));
      setUsefulLife(ex.usefulLife);
      setHydratedId(ex.id);
    }
  }, [id, ex, hydratedId]);

  useEffect(() => {
    if (toolQuery.error) {
      toast.error(
        toolQuery.error instanceof Error ? toolQuery.error.message : "Gagal memuat peralatan",
      );
    }
  }, [toolQuery.error]);

  const costNum = Number(purchaseCost);
  const lifeNum = Number(usefulLife);
  const estimatedCostPerUse =
    costNum > 0 && lifeNum > 0
      ? Math.round(costNum / lifeNum)
      : ex?.costPerUse
        ? Number(ex.costPerUse)
        : null;

  const save = async () => {
    if (!name.trim()) {
      toast.error("Nama peralatan wajib diisi");
      return;
    }
    if (!purchaseCost || costNum <= 0) {
      toast.error("Harga beli peralatan wajib diisi");
      return;
    }
    if (!usefulLife || lifeNum <= 0) {
      toast.error("Estimasi masa pakai wajib lebih dari 0");
      return;
    }

    try {
      const payload = {
        name: name.trim(),
        purchaseCost,
        usefulLife: lifeNum,
      };

      const response = ex
        ? await updateMutation.mutateAsync({ id: ex.id, body: payload })
        : await createMutation.mutateAsync(payload);

      toast.success("Peralatan disimpan");
      if (returnTo) {
        const sep = returnTo.includes("?") ? "&" : "?";
        nav({ href: `${returnTo}${sep}addedToolId=${encodeURIComponent(response.id)}`, replace: true } as never);
      } else {
        nav({ to: "/inventory/$id", params: { id: response.id }, replace: true });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Peralatan gagal disimpan");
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
            Informasi Peralatan
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Identitas aset atau peralatan produksi yang digunakan di dapur.
          </p>
        </div>

        <Field label="Nama peralatan">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
            placeholder="cth. Stand Mixer 5L"
          />
        </Field>
      </Card>

      <Card className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Biaya & Penyusutan Alat
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Digunakan untuk menghitung beban penyusutan peralatan per pemakaian.
          </p>
        </div>

        <Field label="Harga beli alat" hint="Total harga perolehan saat membeli peralatan ini.">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
              Rp
            </span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={formatThousands(purchaseCost)}
              onChange={(e) => setPurchaseCost(sanitizeDigits(e.target.value))}
              className={`${inputCls} pl-10 font-semibold tabular-nums`}
            />
          </div>
        </Field>

        <Field
          label="Estimasi masa pakai"
          hint="Perkiraan berapa kali alat dapat dipakai sebelum perlu diganti."
        >
          <div className="relative">
            <input
              type="number"
              step="any"
              min={1}
              placeholder="0"
              value={usefulLife}
              onChange={(e) => setUsefulLife(e.target.value)}
              className={`${inputCls} pr-24 tabular-nums`}
            />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
              kali pakai
            </span>
          </div>
        </Field>

        {estimatedCostPerUse !== null && (
          <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3.5 py-2.5 text-xs">
            <span className="text-muted-foreground">Estimasi biaya per pemakaian</span>
            <span className="font-semibold tabular-nums text-foreground">
              Rp {estimatedCostPerUse.toLocaleString("id-ID")} / pakai
            </span>
          </div>
        )}
      </Card>
    </form>
  );
}
