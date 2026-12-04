import { Calculator, Info, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { rupiah } from "@/lib/db/labels";

export type HppBreakdownDialogProps = {
  productionType: "unit" | "batch";
  materialCost: number;
  laborCost: number; // sudah dikalikan complexity multiplier
  toolDepreciation: number;
  riskBuffer: number;
  hpp: number;
  complexityMultiplier: number;
  difficultyLevel: number;
  estimatedLaborMinutes: number;
  laborRatePerHour: number;
  riskBufferPercentage: number; // desimal 0..1
  targetMarginPercent?: number | undefined;
};

const fmtNum = (n: number, maxFraction = 2) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: maxFraction }).format(n);

const pct = (decimal: number) => `${fmtNum(decimal * 100, 2)}%`;

const formatCompactRupiah = (value: number) => {
  if (value >= 1_000_000) return `Rp${fmtNum(value / 1_000_000, 1)}jt`;
  if (value >= 1_000) return `Rp${fmtNum(value / 1_000, 0)}rb`;
  return `Rp${value}`;
};

function FormulaCard({
  symbol,
  label,
  symbolicFormula,
  substitutedFormula,
  value,
  note,
}: {
  symbol: ReactNode;
  label: string;
  symbolicFormula: ReactNode;
  substitutedFormula: string;
  value: string;
  note?: string | undefined;
}) {
  return (
    <div className="rounded-xl border bg-card p-3.5 transition-colors hover:border-border/80">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">{label}</span>
        <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
          {symbol}
        </span>
      </div>
      <div className="mt-2 rounded-lg bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-foreground">
        {symbolicFormula}
      </div>
      <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-muted-foreground break-words">
        = {substitutedFormula}
      </p>
      <p className="mt-1 text-sm font-bold tabular-nums text-foreground">{value}</p>
      {note ? <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{note}</p> : null}
    </div>
  );
}

export function HppBreakdownDialog(props: HppBreakdownDialogProps) {
  const {
    productionType,
    materialCost,
    laborCost,
    toolDepreciation,
    riskBuffer,
    hpp,
    complexityMultiplier,
    difficultyLevel,
    estimatedLaborMinutes,
    laborRatePerHour,
    riskBufferPercentage,
    targetMarginPercent,
  } = props;

  const unitLabel = productionType === "batch" ? "per batch" : "per pcs / unit";
  const rawLaborCost = (estimatedLaborMinutes / 60) * laborRatePerHour;
  const subtotal = materialCost + laborCost + toolDepreciation;

  const validMargin =
    targetMarginPercent != null && targetMarginPercent > 0 && targetMarginPercent < 100
      ? targetMarginPercent
      : null;

  const recommended = validMargin != null ? Math.ceil(hpp / (1 - validMargin / 100)) : null;
  const estimatedProfit = recommended != null ? recommended - hpp : null;

  // Proporsi biaya untuk bar horizontal ringkas
  const costSegments = [
    { name: "Bahan baku", symbol: "C_b", value: Math.max(0, materialCost), color: "#0ea5e9" },
    { name: "Tenaga kerja", symbol: "C_t", value: Math.max(0, laborCost), color: "#f59e0b" },
    { name: "Alat & utilitas", symbol: "D_a", value: Math.max(0, toolDepreciation), color: "#8b5cf6" },
    { name: "Buffer risiko", symbol: "B_r", value: Math.max(0, riskBuffer), color: "#ef4444" },
  ].filter((item) => item.value > 0);

  // Titik kurva simulasi Margin (%) vs Harga Jual (Rp)
  const baseMargins = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70];
  const activeMarginPoint =
    validMargin != null && validMargin <= 85 ? Math.round(validMargin * 10) / 10 : null;

  const marginSteps = Array.from(
    new Set(activeMarginPoint != null ? [...baseMargins, activeMarginPoint] : baseMargins),
  ).sort((a, b) => a - b);

  const simulationCurve =
    hpp > 0
      ? marginSteps.map((m) => {
          const sellPrice = Math.ceil(hpp / (1 - m / 100));
          return {
            margin: m,
            sellPrice,
            profit: sellPrice - hpp,
          };
        })
      : [];

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
          <Calculator className="h-3.5 w-3.5" />
          Detail rumus
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Detail Kalkulasi HPP & Simulasi Harga ({unitLabel})</DialogTitle>
          <DialogDescription>
            Rincian matematis modal produksi serta kurva sensitivitas harga jual terhadap target margin.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          {/* 1. Ringkasan Angka Utama (KPI Strip) */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border bg-card p-3">
              <p className="text-[11px] font-medium text-muted-foreground">Total HPP</p>
              <p className="mt-1 text-base font-bold tabular-nums text-foreground">{rupiah(hpp)}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">{unitLabel}</p>
            </div>
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">
                Harga Rekomendasi {validMargin != null ? `(${fmtNum(validMargin)}%)` : ""}
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-primary">
                {recommended != null ? rupiah(recommended) : "—"}
              </p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {validMargin != null ? "Batas bawah harga jual" : "Margin belum diatur"}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-3">
              <p className="text-[11px] font-medium text-muted-foreground">Estimasi Laba</p>
              <p className="mt-1 text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {estimatedProfit != null ? rupiah(estimatedProfit) : "—"}
              </p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {validMargin != null ? `${fmtNum(validMargin)}% dari harga jual` : "Per unit/batch"}
              </p>
            </div>
          </div>

          {/* 2. Rumus Utama Simbolik + Legenda */}
          <div className="rounded-xl border bg-muted/30 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Persamaan Utama HPP
            </p>
            <div className="mt-2 rounded-lg border bg-background px-3 py-2 font-mono text-xs font-semibold text-foreground">
              HPP = [ C<sub>b</sub> + (C<sub>t</sub> × k<sub>c</sub>) + D<sub>a</sub> ] × (1 + r<sub>b</sub>)
            </div>

            <div className="mt-2 space-y-1 font-mono text-[11px] leading-relaxed text-foreground/90">
              <p>
                = [{rupiah(materialCost)} + ({rupiah(rawLaborCost)} × {fmtNum(complexityMultiplier)}) +{" "}
                {rupiah(toolDepreciation)}] × (1 + {pct(riskBufferPercentage)})
              </p>
              <p>
                = [{rupiah(materialCost)} + {rupiah(laborCost)} + {rupiah(toolDepreciation)}] ×{" "}
                {fmtNum(1 + riskBufferPercentage, 4)}
              </p>
              <p>
                = {rupiah(subtotal)} × {fmtNum(1 + riskBufferPercentage, 4)} ={" "}
                <span className="font-bold text-foreground">{rupiah(hpp)}</span>
              </p>
            </div>

            {/* Legenda Simbol */}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t pt-2.5 text-[11px] text-muted-foreground">
              <span>
                <strong className="font-mono text-foreground">C<sub>b</sub></strong>: Bahan baku
              </span>
              <span>
                <strong className="font-mono text-foreground">C<sub>t</sub></strong>: Tenaga dasar
              </span>
              <span>
                <strong className="font-mono text-foreground">k<sub>c</sub></strong>: Faktor kompleksitas
              </span>
              <span>
                <strong className="font-mono text-foreground">D<sub>a</sub></strong>: Depresiasi alat
              </span>
              <span>
                <strong className="font-mono text-foreground">r<sub>b</sub></strong>: Rasio buffer risiko
              </span>
            </div>
          </div>

          {/* 3. Bar Proporsi Struktur Biaya */}
          {costSegments.length > 0 && hpp > 0 ? (
            <div className="rounded-xl border bg-card p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Struktur Komponen Modal
                </p>
                <span className="text-[11px] text-muted-foreground">100% = {rupiah(hpp)}</span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                {costSegments.map((seg) => (
                  <div
                    key={seg.name}
                    style={{
                      width: `${(seg.value / hpp) * 100}%`,
                      backgroundColor: seg.color,
                    }}
                    title={`${seg.name}: ${rupiah(seg.value)} (${fmtNum((seg.value / hpp) * 100, 1)}%)`}
                  />
                ))}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:grid-cols-4">
                {costSegments.map((seg) => (
                  <div key={seg.name} className="flex flex-col">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className="inline-block h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.name}
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {fmtNum((seg.value / hpp) * 100, 1)}%{" "}
                      <span className="font-normal text-muted-foreground">({rupiah(seg.value)})</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* 4. Chart Garis: Kurva Simulasi Margin vs Harga Jual */}
          <div className="rounded-xl border bg-card p-3.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <TrendingUp className="h-3.5 w-3.5 text-primary" />
                Kurva Margin vs. Harga Jual
              </p>
              <span className="font-mono text-[11px] text-muted-foreground">
                P<sub>rec</sub> = HPP ÷ (1 − m)
              </span>
            </div>
            <p className="mb-3 text-[11px] text-muted-foreground">
              Menunjukkan kenaikan harga jual minimum seiring peningkatan target margin (kurva eksponensial).
            </p>

            {simulationCurve.length > 0 ? (
              <>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={simulationCurve}
                      margin={{ top: 12, right: 16, left: 4, bottom: 4 }}
                    >
                      <defs>
                        <linearGradient id="sellPriceGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.25} />
                          <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/60" />
                      <XAxis
                        dataKey="margin"
                        type="number"
                        domain={[10, 70]}
                        ticks={[10, 20, 30, 40, 50, 60, 70]}
                        tickFormatter={(m) => `${m}%`}
                        tick={{ fontSize: 11 }}
                      />
                      <YAxis
                        tickFormatter={formatCompactRupiah}
                        tick={{ fontSize: 11 }}
                        width={64}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || payload.length === 0) return null;
                          const point = payload[0]?.payload as {
                            margin: number;
                            sellPrice: number;
                            profit: number;
                          };
                          return (
                            <div className="rounded-lg border bg-popover p-2.5 text-xs shadow-md">
                              <p className="font-semibold text-foreground">
                                Target Margin: {fmtNum(point.margin)}%
                              </p>
                              <div className="mt-1.5 space-y-1 tabular-nums">
                                <p className="flex justify-between gap-4">
                                  <span className="text-muted-foreground">Harga Jual:</span>
                                  <span className="font-bold text-primary">
                                    {rupiah(point.sellPrice)}
                                  </span>
                                </p>
                                <p className="flex justify-between gap-4">
                                  <span className="text-muted-foreground">Laba Kotor:</span>
                                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                    +{rupiah(point.profit)}
                                  </span>
                                </p>
                                <p className="flex justify-between gap-4 border-t pt-1">
                                  <span className="text-muted-foreground">Modal (HPP):</span>
                                  <span className="text-foreground">{rupiah(hpp)}</span>
                                </p>
                              </div>
                            </div>
                          );
                        }}
                      />

                      {/* Garis patokan modal HPP (titik impas / margin 0%) */}
                      <ReferenceLine
                        y={hpp}
                        stroke="#ef4444"
                        strokeDasharray="4 4"
                        label={{
                          value: "HPP (Impas)",
                          position: "insideBottomRight",
                          fill: "#ef4444",
                          fontSize: 10,
                        }}
                      />

                      {/* Garis vertikal target margin yang sedang dipilih */}
                      {activeMarginPoint != null ? (
                        <ReferenceLine
                          x={activeMarginPoint}
                          stroke="#10b981"
                          strokeDasharray="3 3"
                        />
                      ) : null}

                      <Area
                        type="monotone"
                        dataKey="sellPrice"
                        stroke="#0ea5e9"
                        strokeWidth={2.5}
                        fill="url(#sellPriceGradient)"
                        activeDot={{ r: 5, fill: "#0ea5e9" }}
                      />

                      {/* Titik sorot harga rekomendasi aktif */}
                      {activeMarginPoint != null && recommended != null ? (
                        <ReferenceDot
                          x={activeMarginPoint}
                          y={recommended}
                          r={6}
                          fill="#10b981"
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                      ) : null}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0ea5e9]" />
                    Kurva Harga Jual
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-3 border-t-2 border-dashed border-[#ef4444]" />
                    Batas Impas HPP
                  </span>
                  {activeMarginPoint != null && recommended != null ? (
                    <span className="flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                      <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#10b981]" />
                      Posisi Anda: {fmtNum(activeMarginPoint)}% ({rupiah(recommended)})
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                Tambahkan bahan atau biaya kerja terlebih dahulu untuk melihat kurva harga jual.
              </p>
            )}
          </div>

          {/* 5. Rincian Variabel Formula Simbolik */}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormulaCard
              symbol={
                <>
                  C<sub>b</sub>
                </>
              }
              label="1. Modal Bahan Baku"
              symbolicFormula={
                <>
                  C<sub>b</sub> = ∑ [ (q<sub>i</sub> ÷ k<sub>uom,i</sub>) × P<sub>std,i</sub> ]
                </>
              }
              substitutedFormula={`Total konversi ${fmtNum(costSegments[0]?.value ? 1 : 0) === "1" ? "seluruh bahan resep" : "0 bahan"}`}
              value={rupiah(materialCost)}
              note="qᵢ = takaran resep, k_uom = faktor konversi satuan, P_std = harga referensi standar (non-promo)."
            />

            <FormulaCard
              symbol={
                <>
                  C<sub>t</sub> × k<sub>c</sub>
                </>
              }
              label="2. Tenaga Kerja Terbobot"
              symbolicFormula={
                <>
                  C<sub>labor</sub> = (t ÷ 60) × R<sub>t</sub> × k<sub>c</sub>
                </>
              }
              substitutedFormula={`(${fmtNum(estimatedLaborMinutes)} ÷ 60) × ${rupiah(laborRatePerHour)} × ${fmtNum(complexityMultiplier)}`}
              value={rupiah(laborCost)}
              note={`t = ${fmtNum(estimatedLaborMinutes)} mnt, Rₜ = upah/jam, k꜀ = ${fmtNum(complexityMultiplier)} (Level ${difficultyLevel}).`}
            />

            <FormulaCard
              symbol={
                <>
                  D<sub>a</sub>
                </>
              }
              label="3. Depresiasi Alat & Utilitas"
              symbolicFormula={
                <>
                  D<sub>a</sub> = ∑ [ (C<sub>beli,j</sub> ÷ U<sub>pakai,j</sub>) × n<sub>j</sub> ]
                </>
              }
              substitutedFormula="Akumulasi penyusutan alat & gas/listrik per pakai"
              value={rupiah(toolDepreciation)}
              note="C_beli = harga beli alat, U_pakai = umur ekonomis pakai, n = jumlah/durasi pakai."
            />

            <FormulaCard
              symbol={
                <>
                  B<sub>r</sub>
                </>
              }
              label="4. Buffer Risiko & Susut"
              symbolicFormula={
                <>
                  B<sub>r</sub> = (C<sub>b</sub> + C<sub>labor</sub> + D<sub>a</sub>) × r<sub>b</sub>
                </>
              }
              substitutedFormula={`${rupiah(subtotal)} × ${pct(riskBufferPercentage)}`}
              value={rupiah(riskBuffer)}
              note="Cadangan susut adonan/krim & risiko gagal panggang (3–5% harian, 7–10% pastry/tart)."
            />
          </div>

          {/* 6. Catatan Formula Harga Jual */}
          <div className="rounded-xl border bg-muted/30 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Persamaan Harga Jual Minimum
            </p>
            <div className="mt-1.5 font-mono text-xs font-semibold text-foreground">
              P<sub>rec</sub> = HPP ÷ (1 − m)
            </div>
            {recommended != null && validMargin != null ? (
              <p className="mt-1 font-mono text-[11px] leading-relaxed text-foreground/90">
                = {rupiah(hpp)} ÷ (1 − {fmtNum(validMargin)}%) = {rupiah(hpp)} ÷{" "}
                {fmtNum(1 - validMargin / 100, 4)} ={" "}
                <span className="font-bold text-foreground">{rupiah(recommended)}</span>
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Atur target margin (m) untuk melihat titik harga rekomendasi.
              </p>
            )}
            <p className="mt-2 flex gap-1.5 text-[11px] text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Margin (m) dihitung dari harga jual akhir, bukan markup dari modal. Pada kurva di atas,
                semakin tinggi target margin, kenaikan harga jual akan melengkung tajam ke atas.
              </span>
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}