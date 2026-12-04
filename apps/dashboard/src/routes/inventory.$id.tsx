import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AppShell,
  Badge,
  Button,
  Card,
  Field,
  SectionTitle,
  Sheet,
  inputCls,
  meta,
} from "@/components/app-shell";
import { dateTimeFmt, qtyFmt, rupiah } from "@/lib/db/labels";
import {
  useAddIngredientPrice,
  useDeleteIngredient,
  useIngredient,
  useIngredientPriceHistory,
  useUoms,
} from "@/hooks/use-ingredients";
import { useDeleteTool, useTool } from "@/hooks/use-tools";

export const Route = createFileRoute("/inventory/$id")({
  head: () => meta("Inventori — Cakeshop Manager", "Detail bahan baku atau peralatan."),
  component: InventoryDetailPage,
});

function InventoryDetailPage() {
  const { id } = Route.useParams();
  const nav = Route.useNavigate();

  const ingredientQuery = useIngredient(id);
  const ingredientNotFound =
    ingredientQuery.isError ||
    (ingredientQuery.error as { response?: { status?: number } } | null)?.response?.status === 404;
  const toolQuery = useTool(ingredientNotFound ? id : undefined);

  const uomsQuery = useUoms();
  const priceHistoryQuery = useIngredientPriceHistory(
    ingredientQuery.data ? id : undefined,
    { pageSize: 100 },
  );

  const deleteIngredient = useDeleteIngredient();
  const deleteTool = useDeleteTool();
  const addPrice = useAddIngredientPrice();

  const [price, setPrice] = useState("");
  const [priceQty, setPriceQty] = useState("1");
  const [sheet, setSheet] = useState<"price" | null>(null);

  const ingredient = ingredientQuery.data;
  const tool = toolQuery.data;
  const kind: "ingredient" | "tool" | null = ingredient ? "ingredient" : tool ? "tool" : null;

  const apiPrices = (priceHistoryQuery.data?.data ?? []).map((itemPrice) => ({
    id: itemPrice.id,
    price: Number(itemPrice.price),
    previousPrice: itemPrice.previousPrice == null ? null : Number(itemPrice.previousPrice),
    purchaseQty: itemPrice.purchaseQty == null ? 1 : Number(itemPrice.purchaseQty),
    changedAt: String(itemPrice.changedAt),
  }));

  useEffect(() => {
    const latest = priceHistoryQuery.data?.data?.[0];
    if (latest) {
      const q = Number(latest.purchaseQty ?? 1);
      const qty = Number.isFinite(q) && q > 0 ? q : 1;
      setPrice(String(Math.round(Number(latest.price) * qty)));
      setPriceQty(String(qty));
    }
  }, [priceHistoryQuery.data]);

  const loadError =
    ingredientQuery.isError && toolQuery.isError
      ? toolQuery.error instanceof Error
        ? toolQuery.error.message
        : "Gagal memuat item inventori"
      : undefined;

  if (loadError)
    return (
      <AppShell back title="Inventori gagal dimuat">
        {() => <p className="text-sm text-destructive">{loadError}</p>}
      </AppShell>
    );

  if (!kind)
    return (
      <AppShell back title="Memuat inventori...">
        {() => null}
      </AppShell>
    );

  if (kind === "tool" && tool) {
    const costPerUse = tool.costPerUse != null ? Number(tool.costPerUse) : null;
    const deleting = deleteTool.isPending;
    return (
      <AppShell back>
        {(user) => {
          const isAdmin = user.role === "admin";
          return (
            <div className="pb-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Peralatan
                  </p>
                  <h1 className="font-display text-3xl font-semibold">{tool.name}</h1>
                </div>
                {isAdmin && (
                  <div className="flex gap-2">
                    <Link
                      to="/inventory/form"
                      search={{ id, type: "tool" }}
                      className="rounded-full border p-2.5"
                    >
                      <Pencil className="h-4 w-4" />
                    </Link>
                    <Button
                      variant="danger"
                      className="rounded-full p-2.5"
                      disabled={deleting}
                      aria-label="Hapus peralatan"
                      onClick={async () => {
                        if (!confirm(`Hapus peralatan "${tool.name}"?`)) return;
                        try {
                          await deleteTool.mutateAsync(id);
                          toast.success("Peralatan dihapus");
                          nav({ to: "/kitchen", search: { tab: "inventori" }, replace: true });
                        } catch (error) {
                          toast.error(
                            error instanceof Error ? error.message : "Peralatan gagal dihapus",
                          );
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>

              <Card className="mt-4">
                <p className="text-xs text-muted-foreground">Biaya per pemakaian</p>
                <p className="font-display text-4xl font-semibold">
                  {costPerUse != null ? rupiah(costPerUse) : "-"}
                  <span className="text-base font-normal text-muted-foreground"> / pakai</span>
                </p>
              </Card>

              <Card className="mt-3 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Harga beli</span>
                  <span className="font-semibold">{rupiah(Number(tool.purchaseCost))}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Estimasi masa pakai</span>
                  <span className="font-semibold">{qtyFmt(Number(tool.usefulLife))} kali pakai</span>
                </div>
              </Card>
            </div>
          );
        }}
      </AppShell>
    );
  }

  if (!ingredient) return null;
  const uom = uomsQuery.data?.data.find((itemUom) => itemUom.id === ingredient.purchaseUomId)?.symbol ?? "";
  const low = Number(ingredient.currentStock) < Number(ingredient.minimumStock);
  const deleting = deleteIngredient.isPending;

  return (
    <AppShell back>
      {(user) => {
        const isAdmin = user.role === "admin";
        return (
          <div className="pb-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Bahan baku
                </p>
                <h1 className="font-display text-3xl font-semibold">{ingredient.name}</h1>
              </div>
              {isAdmin && (
                <div className="flex gap-2">
                  <Link
                    to="/inventory/form"
                    search={{ id, type: "ingredient" }}
                    className="rounded-full border p-2.5"
                  >
                    <Pencil className="h-4 w-4" />
                  </Link>
                  <Button
                    variant="danger"
                    className="rounded-full p-2.5"
                    disabled={deleting}
                    aria-label="Hapus bahan"
                    onClick={async () => {
                      if (!confirm(`Hapus bahan "${ingredient.name}"?`)) return;
                      try {
                        await deleteIngredient.mutateAsync(id);
                        toast.success("Bahan dihapus");
                        nav({ to: "/kitchen", search: { tab: "inventori" }, replace: true });
                      } catch (error) {
                        toast.error(
                          error instanceof Error ? error.message : "Bahan gagal dihapus",
                        );
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>

            <Card className={`mt-4 ${low ? "border-destructive/40 bg-destructive/5" : ""}`}>
              <p className="text-xs text-muted-foreground">Stok saat ini</p>
              <p className={`font-display text-4xl font-semibold ${low ? "text-destructive" : ""}`}>
                {qtyFmt(Number(ingredient.currentStock))}{" "}
                <span className="text-base font-normal text-muted-foreground">{uom}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Minimum {qtyFmt(Number(ingredient.minimumStock))} {uom}
                {low && " · di bawah minimum!"}
              </p>
              {isAdmin && (() => {
                const perUnit = Number(ingredient.standardReferencePrice ?? apiPrices[0]?.price ?? 0);
                const packQty = Number(ingredient.standardPurchaseQty ?? 1);
                const hasPack = Number.isFinite(packQty) && packQty > 0 && packQty !== 1;
                const total = perUnit * (hasPack ? packQty : 1);
                return (
                  <p className="mt-2 text-sm">
                    Harga beli{" "}
                    <b>{rupiah(total)}</b>
                    <span className="text-muted-foreground">
                      {" "}/ {hasPack ? `${qtyFmt(packQty)} ` : ""}{uom}
                    </span>
                    {hasPack && (
                      <span className="ml-1 text-xs text-muted-foreground">
                        ({rupiah(perUnit)}/{uom})
                      </span>
                    )}
                  </p>
                );
              })()}
            </Card>

            <div className={`mt-3 grid gap-2.5 ${isAdmin ? "grid-cols-2" : "grid-cols-1"}`}>
              {isAdmin && (
                <Button
                  variant="outline"
                  onClick={() => {
                    const latest = apiPrices[0];
                    const q = latest?.purchaseQty && latest.purchaseQty > 0 ? latest.purchaseQty : 1;
                    setPrice(String(Math.round((latest?.price ?? 0) * q)));
                    setPriceQty(String(q));
                    setSheet("price");
                  }}
                >
                  Update harga
                </Button>
              )}
            </div>

            {isAdmin && (
              <>
                <SectionTitle>Riwayat harga</SectionTitle>
                <Card className="divide-y p-0">
                  {apiPrices.map((p) => {
                    const hasPack = Number.isFinite(p.purchaseQty) && p.purchaseQty > 0 && p.purchaseQty !== 1;
                    const total = p.price * (hasPack ? p.purchaseQty : 1);
                    return (
                    <div key={p.id} className="flex items-center justify-between p-3.5 text-sm">
                      <span className="text-muted-foreground">{dateTimeFmt(p.changedAt)}</span>
                      <span>
                        {p.previousPrice != null && (
                          <span className="mr-2 text-xs text-muted-foreground line-through">
                            {rupiah(p.previousPrice * (hasPack ? p.purchaseQty : 1))}
                          </span>
                        )}
                        <b>{rupiah(total)}</b>
                        <span className="text-muted-foreground"> / {hasPack ? `${qtyFmt(p.purchaseQty)} ` : ""}{uom}</span>
                        {p.previousPrice != null && (
                          <Badge
                            tone={
                              p.price > p.previousPrice
                                ? "ml-2 bg-destructive/10 text-destructive"
                                : "ml-2 bg-success/15 text-success"
                            }
                          >
                            {p.price > p.previousPrice ? "↑" : "↓"}
                          </Badge>
                        )}
                      </span>
                    </div>
                    );
                  })}
                </Card>
              </>
            )}

            <Sheet
              open={sheet === "price"}
              onClose={() => setSheet(null)}
              title="Update harga beli"
            >
              <div className="space-y-4">
                <Field
                  label="Harga beli (Rp)"
                  hint="HPP semua resep yang memakai bahan ini akan otomatis dihitung ulang."
                >
                  <div className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">Rp</span>
                      <input
                        type="number"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className={`${inputCls} pl-10`}
                      />
                    </div>
                    <span className="shrink-0 text-sm text-muted-foreground">untuk</span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={priceQty}
                      onChange={(e) => setPriceQty(e.target.value)}
                      className={`${inputCls} w-24 shrink-0 tabular-nums`}
                    />
                    <span className="shrink-0 text-sm font-medium text-muted-foreground">{uom}</span>
                  </div>
                  {Number(price) > 0 && Number(priceQty) > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      = {rupiah(Number(price) / Number(priceQty))} / {uom}
                    </p>
                  )}
                </Field>
                <Button
                  className="w-full"
                  disabled={addPrice.isPending}
                  onClick={async () => {
                    const total = Number(price);
                    const qty = Number(priceQty);
                    if (!(total >= 0)) {
                      toast.error("Harga tidak valid");
                      return;
                    }
                    if (!Number.isFinite(qty) || qty <= 0) {
                      toast.error("Jumlah satuan harga harus lebih dari 0");
                      return;
                    }
                    try {
                      const perUnit = qty > 0 ? total / qty : total;
                      await addPrice.mutateAsync({ id, body: { price: String(Number(perUnit.toFixed(6))), purchaseQty: String(qty) } });
                      toast.success("Harga diperbarui");
                      setSheet(null);
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Harga gagal diperbarui");
                    }
                  }}
                >
                  Simpan
                </Button>
              </div>
            </Sheet>
          </div>
        );
      }}
    </AppShell>
  );
}
