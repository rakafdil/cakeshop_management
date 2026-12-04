import { Link } from "@tanstack/react-router";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, SectionTitle, inputCls } from "@/components/app-shell";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useTools } from "@/hooks/use-tools";
import { toolsApi } from "@/lib/endpoints/tools";
import { uid } from "@/lib/db/logic";

export type ToolLine = {
  key: string;
  toolId: string;
  toolName?: string;
  quantity: number;
  isNew?: boolean;
  aiConfidence?: "high" | "medium" | "low";
  purchaseCost?: string;
  usefulLife?: number;
};

interface RecipeToolsSectionProps {
  tools: ToolLine[];
  onChange: (next: ToolLine[]) => void;
  returnTo?: string;
  onResolvedTools?: (byId: Record<string, any>) => void;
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

export function RecipeToolsSection({
  tools,
  onChange,
  returnTo,
  onResolvedTools,
}: RecipeToolsSectionProps) {
  const [toolQ, setToolQ] = useState("");
  const [knownTools, setKnownTools] = useState<Record<string, any>>({});
  const toolsQuery = useTools({ pageSize: 5, q: toolQ || undefined });
  const apiTools = toolsQuery.data?.data ?? [];

  useEffect(() => {
    if (apiTools.length === 0) return;
    setKnownTools((prev) => {
      const next = { ...prev };
      for (const t of apiTools) next[t.id] = t;
      return next;
    });
  }, [apiTools]);

  useEffect(() => {
    const missing = tools.map((l) => l.toolId).filter((id) => id && !knownTools[id]);
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(missing.map((id) => toolsApi.get(id).catch(() => null))).then((rows) => {
      if (cancelled) return;
      setKnownTools((prev) => {
        const next = { ...prev };
        for (const row of rows) if (row) next[row.id] = row;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [tools, knownTools]);

  useEffect(() => {
    onResolvedTools?.(knownTools);
  }, [knownTools, onResolvedTools]);

  useEffect(() => {
    if (toolsQuery.error) {
      toast.error(
        toolsQuery.error instanceof Error ? toolsQuery.error.message : "Gagal memuat alat",
      );
    }
  }, [toolsQuery.error]);

  const updateLine = (key: string, patch: Partial<ToolLine>) => {
    onChange(tools.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const toolOptions = useMemo(() => {
    const base = apiTools.map((t) => ({ value: t.id, label: t.name }));
    for (const line of tools) {
      if (!line.toolId || base.some((o) => o.value === line.toolId)) continue;
      const known = knownTools[line.toolId];
      if (known) base.unshift({ value: known.id, label: known.name });
    }
    return base;
  }, [apiTools, tools, knownTools]);

  return (
    <>
      <SectionTitle
        action={
          <div className="flex items-center gap-3">
            <Link
              to="/inventory/form"
              search={{ type: "tool", ...(returnTo ? { returnTo } : {}) }}
              className="flex items-center gap-1 text-sm font-medium text-accent"
            >
              <Plus className="h-4 w-4" />
              Alat baru
            </Link>
            <button
              type="button"
              onClick={() => onChange([...tools, { key: uid("t"), toolId: "", quantity: 1 }])}
              className="flex items-center gap-1 text-sm font-medium text-accent"
            >
              <Plus className="h-4 w-4" />
              Alat
            </button>
          </div>
        }
      >
        Alat
      </SectionTitle>

      <div className="-mt-2 space-y-2.5">
        {tools.length === 0 && <p className="text-sm text-muted-foreground">Belum ada alat.</p>}
        {tools.map((t) => {
          const isAiNew = Boolean(t.isNew || (!t.toolId && t.toolName));
          const conf = t.aiConfidence ? CONFIDENCE_META[t.aiConfidence] : null;

          if (!isAiNew) {
            return (
              <Card key={t.key} className="p-2.5">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label className={microLabelCls}>Nama Alat</label>
                    <SearchableSelect
                      value={t.toolId}
                      onChange={(nextToolId) => updateLine(t.key, { toolId: nextToolId })}
                      options={toolOptions}
                      placeholder="Cari alat..."
                      emptyText="Alat tidak ditemukan"
                      onSearch={setToolQ}
                      isSearching={toolsQuery.isLoading}
                      disableClientFilter
                    />
                  </div>
                  <div className="w-20 shrink-0">
                    <label className={microLabelCls}>Jumlah Unit</label>
                    <input
                      type="number"
                      min={1}
                      value={t.quantity}
                      onChange={(e) => updateLine(t.key, { quantity: Number(e.target.value) })}
                      className={`${compactInputCls} text-center`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onChange(tools.filter((x) => x.key !== t.key))}
                    aria-label="Hapus alat"
                    className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            );
          }

          return (
            <Card key={t.key} className="space-y-2.5 p-3">
              {/* Header ringkas: Badge AI + Confidence + Hapus */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                    <Sparkles className="h-3 w-3" />
                    Alat baru (AI)
                  </span>
                  {conf && (
                    <span className={`rounded-full px-2 py-0.5 font-medium ${conf.cls}`}>
                      {conf.label}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onChange(tools.filter((x) => x.key !== t.key))}
                  aria-label="Hapus alat"
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Baris 1: Nama alat penuh (tidak terpotong) */}
              <div>
                <label className={microLabelCls}>Nama Alat</label>
                <input
                  value={t.toolName ?? ""}
                  onChange={(e) => updateLine(t.key, { toolName: e.target.value })}
                  placeholder="Contoh: Oven, Mixer"
                  className={compactInputCls}
                />
              </div>

              {/* Baris 2: Jumlah, Harga Beli, dan Masa Pakai sejajar */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={microLabelCls}>Jumlah Unit</label>
                  <input
                    type="number"
                    min={1}
                    value={t.quantity}
                    onChange={(e) => updateLine(t.key, { quantity: Number(e.target.value) })}
                    className={`${compactInputCls} text-center`}
                  />
                </div>
                <div>
                  <label className={microLabelCls}>Est. Harga Beli</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Rp 0"
                    value={formatRupiah(t.purchaseCost)}
                    onChange={(e) => updateLine(t.key, { purchaseCost: parseRupiahInput(e.target.value) })}
                    className={compactInputCls}
                  />
                </div>
                <div>
                  <label className={microLabelCls}>Masa Pakai (kali)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="60"
                    value={t.usefulLife ?? ""}
                    onChange={(e) =>
                      updateLine(t.key, { usefulLife: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className={`${compactInputCls} text-center`}
                  />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
