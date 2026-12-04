import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Card, Field, Row, inputCls } from "@/components/app-shell";
import { rupiah } from "@/lib/db/labels";
import { recommendedPrice } from "@/lib/db/logic";
import type { ProductionType } from "@/lib/db/types";

interface ProductPricingSectionProps {
  productId?: string | undefined;
  productionType: ProductionType;
  batchSize?: number | string | null | undefined;
  basePrice: string;
  margin: string;
  recipeVersion?: string | number | undefined;
  recipeHpp: number | null; // HPP resep = total 1 batch produksi
  onBasePriceChange: (digits: string) => void;
  onMarginChange: (margin: string) => void;
}

const formatThousands = (digits: string) => {
  if (!digits) return "";
  const num = Number(digits);
  return Number.isFinite(num) ? num.toLocaleString("id-ID") : "";
};

export function ProductPricingSection({
  productId,
  productionType,
  batchSize,
  basePrice,
  margin,
  recipeVersion,
  recipeHpp,
  onBasePriceChange,
  onMarginChange,
}: ProductPricingSectionProps) {
  const [simulatedHpp, setSimulatedHpp] = useState("");

  const effectiveBatchSize =
    productionType === "batch" ? Math.max(1, Math.floor(Number(batchSize) || 1)) : 1;
  const unitLabel = "per unit jual";
  const basePriceNum = Number(basePrice) || 0;
  const marginNum = Number(margin);
  const isValidMargin = margin !== "" && marginNum >= 0 && marginNum < 100;

  // recipeHpp/simulatedHpp adalah HPP batch (total 1x resep). Harga jual disimpan per unit SKU.
  const effectiveBatchHpp = recipeHpp ?? (simulatedHpp ? Number(simulatedHpp) : null);
  const effectiveHppPerUnit =
    effectiveBatchHpp != null && effectiveBatchHpp > 0
      ? effectiveBatchHpp / effectiveBatchSize
      : null;
  const suggestedPrice =
    effectiveHppPerUnit != null && effectiveHppPerUnit > 0 && isValidMargin
      ? recommendedPrice(effectiveHppPerUnit, marginNum / 100)
      : null;

  const renderSimulationSummary = () => {
    if (effectiveHppPerUnit != null && effectiveHppPerUnit > 0 && suggestedPrice != null) {
      const grossProfit = basePriceNum - effectiveHppPerUnit;
      const actualMarginPct = basePriceNum > 0 ? Math.round((grossProfit / basePriceNum) * 100) : 0;

      return (
        <div className="space-y-2 border-t pt-2.5">
          {productionType === "batch" && effectiveBatchHpp != null && (
            <Row l={recipeHpp != null ? `HPP 1 batch (resep v${recipeVersion})` : "Modal / HPP simulasi (1 batch)"} v={rupiah(effectiveBatchHpp)} />
          )}
          <Row
            l={recipeHpp != null ? "HPP per unit jual" : "Modal / HPP simulasi per unit"}
            v={`${rupiah(effectiveHppPerUnit)} / unit`}
            bold={productionType !== "batch"}
          />
          <Row l={`Harga jual disarankan (margin ${marginNum}%)`} v={`${rupiah(suggestedPrice)} / unit`} bold />
          {basePriceNum > 0 && (
            <>
              <Row l="Estimasi laba kotor per unit" v={`${rupiah(grossProfit)} (${actualMarginPct}%)`} />
              {basePriceNum < suggestedPrice && (
                <p className="text-xs text-destructive">
                  Harga jual di bawah rekomendasi untuk target margin {marginNum}%.
                </p>
              )}
            </>
          )}
          {productionType === "batch" && basePriceNum > 0 && (
            <div className="space-y-1 rounded-lg bg-background/70 p-2.5 text-xs">
              <p className="font-medium text-muted-foreground">Ringkasan 1 batch ({effectiveBatchSize} unit jual)</p>
              <Row l="Total HPP batch" v={rupiah((effectiveHppPerUnit ?? 0) * effectiveBatchSize)} />
              <Row l="Potensi omzet batch" v={rupiah(basePriceNum * effectiveBatchSize)} />
              <Row l="Profit batch" v={rupiah((basePriceNum - (effectiveHppPerUnit ?? 0)) * effectiveBatchSize)} />
            </div>
          )}
          <button
            type="button"
            onClick={() => onBasePriceChange(String(Math.round(suggestedPrice)))}
            className="inline-flex items-center rounded-lg bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent/25"
          >
            Pakai harga disarankan ({rupiah(suggestedPrice)} / unit)
          </button>
        </div>
      );
    }

    if (basePriceNum > 0 && isValidMargin) {
      const estimatedProfit = basePriceNum * (marginNum / 100);
      const maxHppLimit = basePriceNum * (1 - marginNum / 100);

      return (
        <div className="space-y-2 border-t pt-2.5">
          <Row l="Harga jual saat ini" v={`${rupiah(basePriceNum)} ${unitLabel}`} />
          <Row l={`Estimasi laba (${marginNum}%)`} v={`${rupiah(estimatedProfit)} / unit`} bold />
          <Row l="Batas maksimal modal / HPP" v={`${rupiah(maxHppLimit)} / unit`} />
          {productionType === "batch" && (
            <div className="space-y-1 rounded-lg bg-background/70 p-2.5 text-xs">
              <p className="font-medium text-muted-foreground">Ringkasan 1 batch ({effectiveBatchSize} unit jual)</p>
              <Row l="Potensi omzet batch" v={rupiah(basePriceNum * effectiveBatchSize)} />
              <Row l="Estimasi laba batch" v={rupiah(estimatedProfit * effectiveBatchSize)} />
            </div>
          )}
        </div>
      );
    }

    return (
      <p className="text-xs text-muted-foreground">
        Masukkan harga jual per unit atau simulasi modal/HPP untuk melihat perhitungan keuntungan.
      </p>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Harga jual per unit (SKU)"
          hint={
            productionType === "batch"
              ? `Harga untuk 1 unit yang dibeli customer (1 batch menghasilkan ${effectiveBatchSize} unit).`
              : "Harga untuk 1 pcs / unit produk."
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
              value={formatThousands(basePrice)}
              onChange={(e) => onBasePriceChange(e.target.value.replace(/\D/g, ""))}
              className={`${inputCls} pl-10 pr-20 font-medium tabular-nums`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
              / unit
            </span>
          </div>
        </Field>

        <Field label="Target margin %" hint="Persentase keuntungan dari harga jual per unit (0-99%).">
          <div className="space-y-2">
            <div className="relative">
              <input
                type="number"
                min={0}
                max={99}
                value={margin}
                onChange={(e) => onMarginChange(e.target.value)}
                className={`${inputCls} pr-9 font-medium tabular-nums`}
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                %
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[30, 40, 50, 60].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onMarginChange(String(preset))}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    marginNum === preset
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          </div>
        </Field>
      </div>

      <Card className="space-y-3 bg-secondary/50">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Simulasi Harga & Margin ({unitLabel})
          </p>
          {recipeVersion != null && (
            <span className="rounded-full bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              Resep v{recipeVersion}
            </span>
          )}
        </div>

        {recipeHpp == null && (
          <Field
            label={productionType === "batch" ? "Simulasi modal / HPP 1 batch (opsional)" : "Simulasi modal / HPP per unit (opsional)"}
            hint={productionType === "batch"
              ? "Isi perkiraan modal 1 batch resep; sistem akan bagi per unit jual."
              : "Isi perkiraan modal untuk menghitung harga jual ideal sebelum resep dibuat."}
          >
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Contoh: 60.000"
                value={formatThousands(simulatedHpp)}
                onChange={(e) => setSimulatedHpp(e.target.value.replace(/\D/g, ""))}
                className={`${inputCls} pl-10 font-medium tabular-nums`}
              />
            </div>
          </Field>
        )}

        {recipeVersion == null && productId && (
          <div className="flex items-center gap-2 rounded-xl border border-dashed bg-background/60 px-3 py-2.5 text-xs text-muted-foreground">
            <span className="flex-1">HPP otomatis dihitung setelah resep dibuat.</span>
            <Link
              to="/recipes/form"
              search={{ productId }}
              className="shrink-0 font-semibold text-accent hover:underline"
            >
              Buat resep →
            </Link>
          </div>
        )}

        {renderSimulationSummary()}
      </Card>
    </div>
  );
}
