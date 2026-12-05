import { Link } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Card, SectionTitle, inputCls } from "@/components/app-shell";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useTools } from "@/hooks/use-tools";
import { toolsApi } from "@/lib/endpoints/tools";
import { uid } from "@/lib/db/logic";
import { rupiah } from "@/lib/db/labels";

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

// Tinggi disamakan dengan SearchableSelect (mengikuti default inputCls)
const fieldInputCls = `${inputCls} text-sm`;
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

export function RecipeToolsSection({
  tools,
  onChange,
  returnTo,
  onResolvedTools,
}: RecipeToolsSectionProps) {
  const [toolQ, setToolQ] = useState("");
  const [knownTools, setKnownTools] = useState<Record<string, any>>({});
  const [compactMode, setCompactMode] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(true);
  const pendingScrollKeyRef = useRef<string | null>(null);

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

  const addToolLine = () => {
    setSectionOpen(true);
    const newLine = { key: uid("t"), toolId: "", quantity: 1 };
    pendingScrollKeyRef.current = newLine.key;
    onChange([...tools, newLine]);
  };

  useEffect(() => {
    const key = pendingScrollKeyRef.current;
    if (!key || !tools.some((line) => line.key === key)) return;
    const target = document.getElementById(`tool-line-${key}`);
    if (!target) return;
    pendingScrollKeyRef.current = null;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [tools]);

  const removeLine = (key: string) => {
    onChange(tools.filter((x) => x.key !== key));
  };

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
    <Collapsible open={sectionOpen} onOpenChange={setSectionOpen}>
      <section className="space-y-3">
        <SectionTitle
          action={
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {tools.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCompactMode((v) => !v)}
                  title={compactMode ? "Tampilkan detail alat" : "Tampilkan mode ringkas"}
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
                search={{ type: "tool", ...(returnTo ? { returnTo } : {}) }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Wrench className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Alat baru</span>
              </Link>

              <button
                type="button"
                onClick={addToolLine}
                disabled={toolsQuery.isLoading}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-medium text-accent-foreground shadow-xs transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Alat</span>
              </button>
            </div>
          }
        >
          <span className="inline-flex items-center gap-2">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                title={sectionOpen ? "Sembunyikan bagian alat" : "Tampilkan bagian alat"}
                aria-label={sectionOpen ? "Sembunyikan bagian alat" : "Tampilkan bagian alat"}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${sectionOpen ? "rotate-180" : ""}`}
                />
              </button>
            </CollapsibleTrigger>
            <span>Alat</span>
            {tools.length > 0 && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                {tools.length}
              </span>
            )}
          </span>
        </SectionTitle>

        <CollapsibleContent className="space-y-3">
          {tools.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-7 text-center">
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Wrench className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-foreground">Belum ada alat di resep ini</p>
              <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
                Pilih peralatan yang dipakai untuk menghitung depresiasi per produksi.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={addToolLine}
                  disabled={toolsQuery.isLoading}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Alat
                </button>
                <Link
                  to="/inventory/form"
                  search={{ type: "tool", ...(returnTo ? { returnTo } : {}) }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Wrench className="h-3.5 w-3.5 text-muted-foreground" />
                  Buat Alat Baru
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {tools.map((t, idx) => {
                const isAiNew = Boolean(t.isNew || (!t.toolId && t.toolName));
                const conf = t.aiConfidence ? CONFIDENCE_META[t.aiConfidence] : null;
                const tool = t.toolId ? knownTools[t.toolId] : undefined;
                const purchaseCost = Number(tool?.purchaseCost) || 0;
                const usefulLife = Number(tool?.usefulLife) || 0;

                const aiCost = Number(t.purchaseCost) || 0;
                const aiLife = Number(t.usefulLife) || 0;

                return (
                  <Card
                    key={t.key}
                    className={`space-y-2.5 p-3 transition-colors ${
                      isAiNew ? "border-amber-300/80 bg-amber-50/20" : ""
                    }`}
                  >
                    {/* Header Kartu Konsisten */}
                    <div
                      id={`tool-line-${t.key}`}
                      className="flex items-center justify-between gap-2 border-b border-border/60 pb-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">
                          #{idx + 1}
                        </span>

                        {isAiNew && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            <Sparkles className="h-3 w-3" />
                            Alat baru (AI)
                          </span>
                        )}

                        {conf && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${conf.cls}`}
                          >
                            {conf.label}
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {!isAiNew && t.toolId && (
                          <Link
                            to="/inventory/form"
                            search={{
                              id: t.toolId,
                              type: "tool",
                              ...(returnTo ? { returnTo } : {}),
                            }}
                            title={`Edit master alat ${tool?.name ?? ""}`}
                            aria-label={`Edit alat ${tool?.name ?? ""}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => removeLine(t.key)}
                          title="Hapus baris alat"
                          aria-label="Hapus alat"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {!isAiNew ? (
                      <>
                        {/* Baris Utama Alat Terdaftar: Nama Alat & Jumlah Unit sejajar tinggi */}
                        <div className="grid grid-cols-12 gap-2">
                          <div className="col-span-8 sm:col-span-9">
                            {!compactMode && <label className={microLabelCls}>Nama Alat</label>}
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

                          <div className="col-span-4 sm:col-span-3">
                            {!compactMode && <label className={microLabelCls}>Jumlah Unit</label>}
                            <input
                              type="number"
                              min={1}
                              inputMode="numeric"
                              value={t.quantity}
                              onChange={(e) =>
                                updateLine(t.key, {
                                  quantity: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className={`${fieldInputCls} text-center`}
                            />
                          </div>
                        </div>

                        {/* Strip Info Harga & Depresiasi */}
                        {!compactMode && tool && (
                          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground">
                              <span>
                                Harga beli:{" "}
                                <span className="font-medium text-foreground">
                                  {rupiah(purchaseCost)}
                                </span>
                              </span>
                              <span>
                                Masa pakai:{" "}
                                <span className="font-medium text-foreground">
                                  {usefulLife} kali
                                </span>
                              </span>
                            </div>
                            <div className="text-muted-foreground">
                              Depresiasi:{" "}
                              <span className="font-medium text-foreground">
                                {usefulLife > 0
                                  ? `${rupiah(purchaseCost / usefulLife)}/pakai`
                                  : "-"}
                              </span>
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        {/* Baris 1 Alat Baru (AI): Nama Alat */}
                        <div>
                          {!compactMode && <label className={microLabelCls}>Nama Alat</label>}
                          <input
                            value={t.toolName ?? ""}
                            onChange={(e) => updateLine(t.key, { toolName: e.target.value })}
                            placeholder="Contoh: Oven, Mixer"
                            className={fieldInputCls}
                          />
                        </div>

                        {/* Baris 2 Alat Baru (AI): Jumlah Unit, Est. Harga Beli, Masa Pakai */}
                        <div className="grid grid-cols-12 gap-2">
                          <div className={compactMode ? "col-span-12" : "col-span-5 sm:col-span-3"}>
                            {!compactMode && <label className={microLabelCls}>Jumlah Unit</label>}
                            <input
                              type="number"
                              min={1}
                              inputMode="numeric"
                              value={t.quantity}
                              onChange={(e) =>
                                updateLine(t.key, {
                                  quantity: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className={`${fieldInputCls} text-center`}
                            />
                          </div>

                          {!compactMode && (
                            <>
                              <div className="col-span-7 sm:col-span-4">
                                <label className={microLabelCls}>Masa Pakai (kali)</label>
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  inputMode="numeric"
                                  placeholder="60"
                                  value={t.usefulLife ?? ""}
                                  onChange={(e) =>
                                    updateLine(t.key, {
                                      usefulLife: Math.max(1, Number(e.target.value) || 1),
                                    })
                                  }
                                  className={`${fieldInputCls} text-center`}
                                />
                              </div>

                              <div className="col-span-12 sm:col-span-5">
                                <label className={microLabelCls}>Est. Harga Beli</label>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  placeholder="Rp 0"
                                  value={formatRupiah(t.purchaseCost)}
                                  onChange={(e) =>
                                    updateLine(t.key, {
                                      purchaseCost: parseRupiahInput(e.target.value),
                                    })
                                  }
                                  className={fieldInputCls}
                                />
                              </div>
                            </>
                          )}
                        </div>

                        {/* Preview Estimasi Depresiasi untuk Alat Baru */}
                        {!compactMode && aiCost > 0 && aiLife > 0 && (
                          <div className="flex items-center justify-between rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
                            <span>Estimasi depresiasi alat:</span>
                            <span className="font-medium text-foreground">
                              {rupiah((aiCost / aiLife) * (t.quantity || 1))} / produksi
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </Card>
                );
              })}

              {/* Tombol Tambah Cepat di Bawah Daftar */}
              <button
                type="button"
                onClick={addToolLine}
                disabled={toolsQuery.isLoading}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-accent hover:bg-accent/5 hover:text-accent disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah baris alat
              </button>
            </div>
          )}
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
