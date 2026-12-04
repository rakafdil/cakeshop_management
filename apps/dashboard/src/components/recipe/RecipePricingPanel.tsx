import { Card, Field, Row, inputCls } from "@/components/app-shell";
import { HppBreakdownDialog } from "@/components/recipe/HppBreakdownDialog";
import { rupiah } from "@/lib/db/labels";
import { recommendedPrice } from "@/lib/db/logic";
import type { ProductionType } from "@/lib/db/types";

interface RecipePricingPanelProps {
  productionType: ProductionType;
  materialCost: number;
  laborCost: number;
  toolDepreciation: number;
  riskBuffer: number;
  totalHpp: number; // HPP termasuk risk buffer
  complexityMultiplier: number;
  difficultyLevel: number;
  estimatedLaborMinutes: number;
  laborRatePerHour: number;
  riskBufferPercentage: number; // decimal 0..1
  targetMargin: string;
  finalPrice: string;
  activateProduct: boolean;
  onTargetMarginChange: (nextMargin: string) => void;
  onFinalPriceChange: (digits: string) => void;
  onActivateProductChange: (active: boolean) => void;
}

const formatThousands = (digits: string) => {
  if (!digits) return "";
  const num = Number(digits);
  return Number.isFinite(num) ? num.toLocaleString("id-ID") : "";
};

export function RecipePricingPanel({
  productionType,
  materialCost,
  laborCost,
  toolDepreciation,
  riskBuffer,
  totalHpp,
  complexityMultiplier,
  difficultyLevel,
  estimatedLaborMinutes,
  laborRatePerHour,
  riskBufferPercentage,
  targetMargin,
  finalPrice,
  activateProduct,
  onTargetMarginChange,
  onFinalPriceChange,
  onActivateProductChange,
}: RecipePricingPanelProps) {
  const unitLabel = productionType === "batch" ? "per batch" : "per pcs / unit";
  const marginNum = Number(targetMargin);
  const isValidMargin = targetMargin !== "" && marginNum >= 0 && marginNum < 100;

  const baselineSuggestedPrice =
    totalHpp > 0 && isValidMargin ? recommendedPrice(totalHpp, marginNum / 100) : null;

  const finalPriceNum = Number(finalPrice) || 0;
  const grossProfit = finalPriceNum - totalHpp;
  const actualMarginPct = finalPriceNum > 0 ? Math.round((grossProfit / finalPriceNum) * 100) : 0;

  return (
    <Card className="space-y-4 bg-secondary/50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Kalkulasi Modal (HPP) & Harga Jual ({unitLabel})
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Dihitung otomatis dari harga standar bahan, depresiasi alat, dan estimasi waktu kerja.
          </p>
        </div>
        <HppBreakdownDialog
          productionType={productionType}
          materialCost={materialCost}
          laborCost={laborCost}
          toolDepreciation={toolDepreciation}
          riskBuffer={riskBuffer}
          hpp={totalHpp}
          complexityMultiplier={complexityMultiplier}
          difficultyLevel={difficultyLevel}
          estimatedLaborMinutes={estimatedLaborMinutes}
          laborRatePerHour={laborRatePerHour}
          riskBufferPercentage={riskBufferPercentage}
          targetMarginPercent={isValidMargin ? marginNum : undefined}
        />
      </div>

      {/* Rincian Baseline HPP dari Resep */}
      <div className="space-y-1.5 rounded-xl border bg-background/80 p-3 text-sm">
        <Row l="Modal bahan baku" v={rupiah(materialCost)} />
        <Row l="Estimasi tenaga kerja" v={rupiah(laborCost)} />
        <Row l="Depresiasi alat" v={rupiah(toolDepreciation)} />
        <Row l="Buffer risiko" v={rupiah(riskBuffer)} />
        <div className="border-t pt-1.5">
          <Row l={`Total HPP (${unitLabel})`} v={rupiah(totalHpp)} bold />
        </div>
      </div>

      {/* Pengaturan Target Margin */}
      <Field label="Target margin %" hint="Menentukan baseline harga rekomendasi dari HPP.">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-28">
            <input
              type="number"
              min={0}
              max={99}
              value={targetMargin}
              onChange={(e) => onTargetMarginChange(e.target.value)}
              className={`${inputCls} pr-8 font-medium tabular-nums`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
              %
            </span>
          </div>
          {[30, 40, 50, 60].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onTargetMarginChange(String(preset))}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                marginNum === preset
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {preset}%
            </button>
          ))}
        </div>
      </Field>

      {/* Rekomendasi Baseline Harga */}
      {baselineSuggestedPrice != null && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent/10 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              Rekomendasi harga (margin {marginNum}%)
            </p>
            <p className="text-sm font-bold text-foreground">{rupiah(baselineSuggestedPrice)}</p>
          </div>
          <button
            type="button"
            onClick={() => onFinalPriceChange(String(Math.round(baselineSuggestedPrice)))}
            className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground transition hover:opacity-90"
          >
            Pakai harga ini
          </button>
        </div>
      )}

      {/* Input Harga Jual Final Keputusan User */}
      <Field
        label={`Harga jual final (${unitLabel})`}
        hint="Bisa dibulatkan atau disesuaikan secara manual dari harga rekomendasi."
      >
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
            Rp
          </span>
          <input
            type="text"
            inputMode="numeric"
            placeholder="0"
            value={formatThousands(finalPrice)}
            onChange={(e) => onFinalPriceChange(e.target.value.replace(/\D/g, ""))}
            className={`${inputCls} pl-10 pr-24 text-base font-semibold tabular-nums`}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
            / {productionType === "batch" ? "batch" : "unit"}
          </span>
        </div>
      </Field>

      {/* Ringkasan Laba Aktual berdasarkan Harga Final User */}
      {finalPriceNum > 0 && totalHpp > 0 && (
        <div className="space-y-1 border-t pt-2.5 text-xs">
          <Row
            l="Estimasi laba kotor aktual"
            v={`${rupiah(grossProfit)} (${actualMarginPct}%)`}
            bold
          />
          {finalPriceNum < totalHpp && (
            <p className="font-medium text-destructive">
              Peringatan: Harga jual final lebih rendah dari modal HPP!
            </p>
          )}
          {baselineSuggestedPrice != null &&
            finalPriceNum >= totalHpp &&
            finalPriceNum < baselineSuggestedPrice && (
              <p className="text-amber-600 dark:text-amber-400">
                Harga jual di bawah rekomendasi target margin {marginNum}%.
              </p>
            )}
        </div>
      )}

      {/* Opsi langsung mengaktifkan produk saat resep & harga disimpan */}
      <label className="flex items-center justify-between border-t pt-3 text-sm font-medium">
        <span>Aktifkan produk di katalog setelah simpan</span>
        <input
          type="checkbox"
          checked={activateProduct}
          onChange={(e) => onActivateProductChange(e.target.checked)}
          className="h-5 w-5 accent-[var(--accent)]"
        />
      </label>
    </Card>
  );
}
