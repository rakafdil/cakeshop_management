import { Link } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SectionTitle, inputCls } from "@/components/app-shell";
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

export function RecipeToolsSection({ tools, onChange, returnTo, onResolvedTools }: RecipeToolsSectionProps) {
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
      toast.error(toolsQuery.error instanceof Error ? toolsQuery.error.message : "Gagal memuat alat");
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

      <div className="-mt-2 space-y-2">
        {tools.length === 0 && <p className="text-sm text-muted-foreground">Belum ada alat.</p>}
        {tools.map((t) => (
          <div key={t.key} className="space-y-2 rounded-lg border border-border/60 p-2">
            <div className="flex gap-2">
              <div className="flex-[3] space-y-1">
                {t.isNew || (!t.toolId && t.toolName) ? (
                  <>
                    <input
                      value={t.toolName ?? ""}
                      onChange={(e) => updateLine(t.key, { toolName: e.target.value } as any)}
                      placeholder="Nama alat baru"
                      className={inputCls}
                    />
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-amber-700">
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium">Baru dari scan/AI</span>
                      {t.aiConfidence && <span>confidence: {t.aiConfidence}</span>}
                    </div>
                  </>
                ) : (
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
                )}
              </div>
              <input
                type="number"
                min={1}
                value={t.quantity}
                onChange={(e) => updateLine(t.key, { quantity: Number(e.target.value) })}
                className={`${inputCls} w-20 text-center`}
              />
              <button
                type="button"
                onClick={() => onChange(tools.filter((x) => x.key !== t.key))}
                className="px-1"
              >
                <Trash2 className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            {t.isNew && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Harga beli (AI, bisa diedit)"
                  value={t.purchaseCost ?? ""}
                  onChange={(e) => updateLine(t.key, { purchaseCost: e.target.value } as any)}
                  className={inputCls}
                />
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Masa pakai (x pakai)"
                  value={t.usefulLife ?? ""}
                  onChange={(e) => updateLine(t.key, { usefulLife: Math.max(1, Number(e.target.value) || 1) } as any)}
                  className={inputCls}
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
