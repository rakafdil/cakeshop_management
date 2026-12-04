import { useEffect, useState } from "react";
import { Card, Field, Row, inputCls } from "@/components/app-shell";
import { HppBreakdownDialog } from "@/components/recipe/HppBreakdownDialog";
import { rupiah } from "@/lib/db/labels";
import { recommendedPrice } from "@/lib/db/logic";
import type { ProductionType } from "@/lib/db/types";

interface RecipePricingPanelProps {
  productionType: ProductionType;
  productBatchSize?: number | null;
  materialCost: number;
  laborCost: number;
  toolDepreciation: number;
  riskBuffer: number;
  totalHpp: number; // HPP total 1 batch resep (termasuk risk buffer)
  complexityMultiplier: number;
  difficultyLevel: number;
  estimatedLaborMinutes: number;
  laborRatePerHour: number;
  riskBufferPercentage: number; // decimal 0..1
  targetMargin: string;
  finalPrice: string; // harga jual final PER UNIT SKU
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
  productBatchSize,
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
  const [simYieldUnits, setSimYieldUnits] = useState(() =>
    String(productionType === "batch" ? Math.max(1, Math.floor(productBatchSize ?? 1)) : 1),
  );

  useEffect(() => {
    if (productionType === "unit") {
      setSimYieldUnits("1");
      return;
    }
    if (productBatchSize && productBatchSize > 0) setSimYieldUnits(String(Math.floor(productBatchSize)));
  }, [productionType, productBatchSize]);

  const yieldUnits = productionType === "batch" ? Math.max(1, Math.floor(Number(simYieldUnits) || 1)) : 1;
  const hppPerUnit = yieldUnits > 0 ? totalHpp / yieldUnits : totalHpp;
  const marginNum = Number(targetMargin);
  const isValidMargin = targetMargin !== "" && marginNum >= 0 && marginNum < 100;

  // Harga jual disimpan sebagai per-unit SKU. Simulasi yield hanya sementara (tidak disimpan ke resep).
  const baselineSuggestedPricePerUnit =
    hppPerUnit > 0 && isValidMargin ? recommendedPrice(hppPerUnit, marginNum / 100) : null;

  const finalPriceNum = Number(finalPrice) || 0;
  const grossProfitPerUnit = finalPriceNum - hppPerUnit;
  const actualMarginPct = finalPriceNum > 0 ? Math.round((grossProfitPerUnit / finalPriceNum) * 100) : 0;

  return (
    <Card className="space-y-4 bg-secondary/50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Kalkulasi Modal (HPP) & Harga Jual
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            HPP dihitung untuk 1 batch resep. Harga jual disimpan per 1 unit SKU.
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

      <div className="space-y-1.5 rounded-xl border bg-background/80 p-3 text-sm">
        <Row l="Modal bahan baku (1 batch)" v={rupiah(materialCost)} />
        <Row l="Estimasi tenaga kerja (1 batch)" v={rupiah(laborCost)} />
        <Row l="Depresiasi alat (1 batch)" v={rupiah(toolDepreciation)} />
        <Row l="Buffer risiko (1 batch)" v={rupiah(riskBuffer)} />
        <div className="border-t pt-1.5">
          <Row l="Total HPP 1 batch resep" v={rupiah(totalHpp)} bold />
        </div>
      </div>

      {productionType === "batch" && (
        <Field
          label="Simulator hasil unit per batch (sementara)"
          hint="Hanya untuk simulasi di halaman resep, tidak disimpan ke resep. Gunakan batch size produk sebagai acuan final."
        >
          <div className="relative w-40">
            <input
              type="number"
              min={1}
              step={1}
              value={simYieldUnits}
              onChange={(e) => setSimYieldUnits(e.target.value)}
              className={`${inputCls} pr-14 tabular-nums`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">unit</span>
          </div>
        </Field>
      )}

      <div className="space-y-1.5 rounded-xl border bg-background/80 p-3 text-sm">
        <Row l={`HPP per unit jual${productionType === "batch" ? ` (÷ ${yieldUnits})` : ""}`} v={rupiah(hppPerUnit)} bold />
      </div>

      <Field label="Target margin %" hint="Menentukan rekomendasi harga jual per unit.">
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

      {baselineSuggestedPricePerUnit != null && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent/10 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              Rekomendasi harga jual per unit (margin {marginNum}%)
            </p>
            <p className="text-sm font-bold text-foreground">{rupiah(baselineSuggestedPricePerUnit)} / unit</p>
          </div>
          <button
            type="button"
            onClick={() => onFinalPriceChange(String(Math.round(baselineSuggestedPricePerUnit)))}
            className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-foreground transition hover:opacity-90"
          >
            Pakai harga ini
          </button>
        </div>
      )}

      <Field
        label="Harga jual final per unit (SKU)"
        hint="Harga yang disimpan ke produk adalah harga per 1 unit jual. Bisa dibulatkan manual."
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
            className={`${inputCls} pl-10 pr-20 text-base font-semibold tabular-nums`}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/ unit</span>
        </div>
      </Field>

      {finalPriceNum > 0 && hppPerUnit > 0 && (
        <div className="space-y-1 border-t pt-2.5 text-xs">
          <Row l="Laba kotor per unit" v={`${rupiah(grossProfitPerUnit)} (${actualMarginPct}%)`} bold />
          {productionType === "batch" && (
            <div className="space-y-1 rounded-lg bg-background/70 p-2.5">
              <p className="font-medium text-muted-foreground">Ringkasan 1 batch ({yieldUnits} unit)</p>
              <Row l="Total HPP batch" v={rupiah(totalHpp)} />
              <Row l="Potensi omzet batch" v={rupiah(finalPriceNum * yieldUnits)} />
              <Row l="Profit batch" v={rupiah(grossProfitPerUnit * yieldUnits)} />
            </div>
          )}
          {finalPriceNum < hppPerUnit && (
            <p className="font-medium text-destructive">Peringatan: Harga jual final lebih rendah dari HPP per unit!</p>
          )}
          {baselineSuggestedPricePerUnit != null && finalPriceNum >= hppPerUnit && finalPriceNum < baselineSuggestedPricePerUnit && (
            <p className="text-amber-600 dark:text-amber-400">Harga jual di bawah rekomendasi target margin {marginNum}%.</p>
          )}
        </div>
      )}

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
