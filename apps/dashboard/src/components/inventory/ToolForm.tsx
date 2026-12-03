import { useNavigate } from "@tanstack/react-router";
import { Loader2, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, Field, inputCls } from "@/components/app-shell";
import { useEstimatePrice } from "@/hooks/use-ai";
import { useCreateTool, useTool, useUpdateTool } from "@/hooks/use-tools";
import { formatThousands, type InventoryFormProps, sanitizeDigits } from "./inventory-form.types";

export function ToolForm({ id, formId, returnTo, onStatusChange }: InventoryFormProps) {
  const nav = useNavigate();

  const [hydratedId, setHydratedId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [purchaseCost, setPurchaseCost] = useState("");
  const [usefulLife, setUsefulLife] = useState("");
  const [aiNote, setAiNote] = useState<{ note: string; confidence: string; provider: string; sources: { title: string; url: string }[] } | null>(null);

  const toolQuery = useTool(id);
  const createMutation = useCreateTool();
  const updateMutation = useUpdateTool();
  const estimatePriceMutation = useEstimatePrice();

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
      setAiNote(null);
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

  const handleEstimatePrice = async () => {
    if (!name.trim() || name.trim().length < 2) {
      toast.error("Isi nama peralatan dulu (minimal 2 karakter)");
      return;
    }
    try {
      const result = await estimatePriceMutation.mutateAsync({ type: "tool", name: name.trim() });
      if (result.type !== "tool") {
        toast.error("Respons AI tidak sesuai");
        return;
      }
      setPurchaseCost(sanitizeDigits(result.suggestedPurchaseCost));
      setUsefulLife(String(result.suggestedUsefulLife));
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
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Biaya & Penyusutan Alat
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Digunakan untuk menghitung beban penyusutan peralatan per pemakaian.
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
    </form>
  );
}
