import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell, Badge, Card, Row, SectionTitle, meta } from "@/components/app-shell";
import { HppBreakdownDialog } from "@/components/recipe/HppBreakdownDialog";
import { useRecipe } from "@/hooks/use-recipes";
import { useProduct } from "@/hooks/use-products";
import { useUomConversions } from "@/hooks/use-ingredients";
import { http } from "@/lib/api";
import { calculateClientHpp } from "@/lib/recipe-hpp";
import { qtyFmt, rupiah } from "@/lib/db/labels";
import { productsApi } from "@/lib/endpoints/products";

export const Route = createFileRoute("/recipes/$id")({
  head: () => meta("Resep - Cakeshop Manager", "Bahan, langkah, alat, dan rincian HPP resep."),
  component: RecipeDetail,
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function RecipeDetail() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const [applyingPrice, setApplyingPrice] = useState(false);
  const { data: r, isLoading, error } = useRecipe(id);
  const { product } = useProduct(r?.productId);
  const uomConversionsQuery = useUomConversions({ pageSize: 200 });
  const laborRatesQuery = useQuery({
    queryKey: ["labor-rates", "latest"],
    queryFn: async () => {
      const res = await http.get<{ data: { ratePerHour: string | number; effectiveDate?: string; createdAt?: string }[] }>(
        "/labor-rates",
        { params: { page: 1, pageSize: 20 } },
      );
      return res.data.data;
    },
    staleTime: 1000 * 60 * 10,
  });

  const laborRatePerHour = useMemo(() => {
    const rates = laborRatesQuery.data ?? [];
    const sorted = [...rates].sort((a, b) => {
      const byDate = String(b.effectiveDate ?? "").localeCompare(String(a.effectiveDate ?? ""));
      if (byDate !== 0) return byDate;
      return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
    });
    const n = Number(sorted[0]?.ratePerHour);
    return Number.isFinite(n) ? n : 0;
  }, [laborRatesQuery.data]);

  const hpp = useMemo(() => {
    if (!r) return null;
    const ingredientsById = new Map(r.ingredients.map((l: any) => [l.ingredientId, l.ingredient]));
    const toolsById = new Map(r.tools.map((l: any) => [l.toolId, l.tool]));
    const ings = r.ingredients.map((l: any) => ({
      ingredientId: l.ingredientId,
      quantity: String(l.quantity),
      uomId: l.uomId,
    }));
    const tools = r.tools.map((l: any) => ({ toolId: l.toolId, quantity: Number(l.quantity) || 1 }));
    return calculateClientHpp({
      ings,
      tools,
      ingredientsById: ingredientsById as any,
      toolsById: toolsById as any,
      conversions: (uomConversionsQuery.data?.data ?? []) as any,
      laborRatePerHour,
      difficulty: r.difficultyLevel,
      estimatedLaborMinutes: Number(r.estimatedLaborMinutes) || 0,
      riskBufferPercentage: Number(r.riskBufferPercentage ?? 0.1),
    });
  }, [r, uomConversionsQuery.data, laborRatePerHour]);

  return (
    <AppShell back>
      {(user) => {
        const isAdmin = user.role === "admin";
        if (isLoading) return <div className="py-12 text-center text-sm text-muted-foreground">Memuat resep...</div>;
        if (error || !r) return <div className="py-12 text-center text-sm text-muted-foreground">Resep tidak ditemukan.</div>;

        const steps = (r.preparationSteps ?? "").split("\n").filter((s: string) => s.trim());
        const riskPct = Number(r.riskBufferPercentage ?? 0.1);
        const totalHpp = hpp?.hpp ?? (r.baselineCost ? Number(r.baselineCost) : 0);
        const marginFromPrice = product && Number(product.basePrice) > 0 && totalHpp > 0
          ? Math.max(0, 1 - totalHpp / Number(product.basePrice))
          : 0.4;
        const targetMarginPct = marginFromPrice;
        const recPrice = totalHpp > 0 && targetMarginPct < 1 ? Math.ceil(totalHpp / (1 - targetMarginPct)) : null;
        const priceDiffers = product && recPrice != null && Math.round(Number(product.basePrice)) !== recPrice;

        const applyRecommendedPrice = async () => {
          if (!product || recPrice == null) return;
          setApplyingPrice(true);
          try {
            if (UUID_RE.test(product.id)) {
              await productsApi.update(product.id, { basePrice: String(recPrice) });
            }
            await queryClient.invalidateQueries({ queryKey: ["products"] });
            toast.success(`Harga ${product.name} diperbarui ke ${rupiah(recPrice)}`);
          } catch (err) {
            toast.error((err as Error).message || "Gagal memperbarui harga produk");
          } finally {
            setApplyingPrice(false);
          }
        };

        return (
          <div className="pb-6">
            <div className="flex h-36 items-end rounded-3xl bg-hero p-5 text-primary-foreground">
              <div>
                <p className="text-xs opacity-80">Versi {r.version}</p>
                <h1 className="font-display text-3xl font-semibold">{product?.name ?? "Resep"}</h1>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="flex items-center gap-1"><Clock className="h-4 w-4" />{Number(r.estimatedLaborMinutes)} menit</span>
              <span>· Kesulitan {"★".repeat(r.difficultyLevel)}{"☆".repeat(5 - r.difficultyLevel)}</span>
              {!r.isComplete && <Badge tone="bg-warning/25 text-foreground">Draf</Badge>}
              {isAdmin && <Link to="/recipes/form" search={{ id }} className="ml-auto inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium text-foreground"><Pencil className="h-3 w-3" />Edit</Link>}
            </div>

            <SectionTitle>Bahan</SectionTitle>
            <Card className="divide-y p-0">
              {r.ingredients.length === 0 && <p className="p-4 text-sm text-muted-foreground">Belum ada bahan.</p>}
              {r.ingredients.map((ri: any) => {
                const lineCost = (() => {
                  if (!hpp) return null;
                  // approximate per-line display not stored; skip individual line cost for now
                  return null;
                })();
                return (
                  <div key={ri.id} className="flex justify-between gap-3 p-3.5 text-sm">
                    <div><p>{ri.ingredient?.name ?? "-"}</p>{ri.notes && <p className="text-xs text-muted-foreground">{ri.notes}</p>}</div>
                    <span className="text-right text-muted-foreground">{qtyFmt(Number(ri.quantity))} {ri.uom?.symbol ?? ""}{lineCost != null && <span className="block text-foreground">{rupiah(lineCost)}</span>}</span>
                  </div>
                );
              })}
            </Card>

            <SectionTitle>Langkah</SectionTitle>
            {steps.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada langkah.</p> : (
              <ol className="space-y-3">
                {steps.map((s: string, i: number) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>
                    <span className="pt-0.5">{s}</span>
                  </li>
                ))}
              </ol>
            )}

            <SectionTitle>Alat</SectionTitle>
            <div className="flex flex-wrap gap-2">
              {r.tools.map((t: any) => <span key={t.id} className="rounded-full bg-secondary px-3 py-1 text-sm">{t.tool?.name ?? "-"}{Number(t.quantity) > 1 && ` x${t.quantity}`}</span>)}
              {r.tools.length === 0 && <span className="text-sm text-muted-foreground">-</span>}
            </div>

            {isAdmin && hpp && (
              <>
                <div className="mt-6 mb-3 flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold">Rincian HPP</h2>
                  <HppBreakdownDialog
                    productionType={(product?.productionType as "unit" | "batch") ?? "unit"}
                    materialCost={hpp.materialCost}
                    laborCost={hpp.laborCost}
                    toolDepreciation={hpp.toolDepreciation}
                    riskBuffer={hpp.riskBuffer}
                    hpp={hpp.hpp}
                    complexityMultiplier={hpp.complexityMultiplier}
                    difficultyLevel={r.difficultyLevel}
                    estimatedLaborMinutes={Number(r.estimatedLaborMinutes) || 0}
                    laborRatePerHour={laborRatePerHour}
                    riskBufferPercentage={riskPct}
                    targetMarginPercent={targetMarginPct * 100}
                  />
                </div>
                <Card className="space-y-2">
                  <Row l="Bahan baku" v={rupiah(hpp.materialCost)} />
                  <Row l={`Tenaga kerja (${Number(r.estimatedLaborMinutes)} mnt)`} v={rupiah(hpp.laborCost)} />
                  <Row l="Penyusutan alat" v={rupiah(hpp.toolDepreciation)} />
                  <Row l="Pengali kompleksitas" v={`x${hpp.complexityMultiplier.toFixed(1)}`} />
                  <Row l={`Buffer risiko ${Math.round(riskPct * 10000) / 100}%`} v={rupiah(hpp.riskBuffer)} />
                  <div className="border-t pt-2"><Row l="HPP" v={rupiah(hpp.hpp)} bold /></div>
                  {recPrice != null && (
                    <Row l={`Harga min. (margin ${Math.round(targetMarginPct * 100)}%)`} v={rupiah(recPrice)} bold />
                  )}
                  {product && <Row l="Harga jual saat ini" v={rupiah(Number(product.basePrice))} />}
                  {isAdmin && product && priceDiffers && recPrice != null && (
                    <div className="border-t pt-2 space-y-1.5">
                      {Number(product.basePrice) < recPrice && (
                        <p className="text-xs text-destructive">
                          Harga jual saat ini di bawah rekomendasi untuk margin {Math.round(targetMarginPct * 100)}%.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={applyingPrice}
                          onClick={() => void applyRecommendedPrice()}
                          className="inline-flex items-center rounded-lg bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-50"
                        >
                          {applyingPrice ? "Memperbarui..." : `Pakai harga disarankan (${rupiah(recPrice)})`}
                        </button>
                        <Link
                          to="/products/form"
                          search={{ id: product.id }}
                          className="inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary"
                        >
                          Buka form produk
                        </Link>
                      </div>
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        );
      }}
    </AppShell>
  );
}