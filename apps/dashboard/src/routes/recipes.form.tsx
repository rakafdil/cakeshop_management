import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, Button, meta } from "@/components/app-shell";
import { RecipeBasicInfoSection } from "@/components/recipe/RecipeBasicInfoSection";
import {
  type IngLine,
  RecipeIngredientsSection,
} from "@/components/recipe/RecipeIngredientsSection";
import { RecipePricingPanel } from "@/components/recipe/RecipePricingPanel";
import { RecipeStepsSection } from "@/components/recipe/RecipeStepsSection";
import { RecipeToolsSection, type ToolLine } from "@/components/recipe/RecipeToolsSection";
import {
  calculateHppBreakdown,
  canBeComplete,
  targetMargin as getProductTargetMargin,
  nowIso,
  uid,
} from "@/lib/db/logic";
import { getDb, mutate, useDb } from "@/lib/db/store";
import type { ProductionType } from "@/lib/db/types";

export const Route = createFileRoute("/recipes/form")({
  validateSearch: (s: Record<string, unknown>): { id?: string; productId?: string } => ({
    ...(typeof s["id"] === "string" ? { id: s["id"] } : {}),
    ...(typeof s["productId"] === "string" ? { productId: s["productId"] } : {}),
  }),
  head: () => meta("Form Resep — Cakeshop Manager", "Tambah atau ubah resep produk."),
  component: RecipeForm,
});

function RecipeForm() {
  const { id, productId: preselectedProductId } = Route.useSearch();
  const db = useDb();
  const nav = useNavigate();
  const init = getDb();
  const existing = id ? init.recipe.find((r) => r.id === id) : undefined;
  const defaultProductId = existing?.productId ?? preselectedProductId ?? init.product[0]?.id ?? "";
  const initialProduct = init.product.find((p) => p.id === defaultProductId);

  const [productId, setProductId] = useState(defaultProductId);
  const [version, setVersion] = useState(existing?.version ?? "1.0");
  const [difficulty, setDifficulty] = useState(existing?.difficultyLevel ?? 3);
  const [minutes, setMinutes] = useState(String(existing?.estimatedLaborMinutes ?? 60));
  const [steps, setSteps] = useState<string[]>(
    existing ? existing.preparationSteps.split("\n").filter(Boolean) : [""],
  );
  const [ings, setIngs] = useState<IngLine[]>(
    existing
      ? init.recipeIngredient
          .filter((x) => x.recipeId === existing.id)
          .map((x) => ({
            key: x.id,
            ingredientId: x.ingredientId,
            quantity: String(x.quantity),
            uomId: x.uomId,
            notes: x.notes ?? "",
          }))
      : [],
  );
  const [tools, setTools] = useState<ToolLine[]>(
    existing
      ? init.recipeTool
          .filter((x) => x.recipeId === existing.id)
          .map((x) => ({ key: x.id, toolId: x.toolId, quantity: x.quantity }))
      : [],
  );
  const [complete, setComplete] = useState(existing?.isComplete ?? false);
  const [targetMargin, setTargetMargin] = useState(() =>
    String(Math.round(getProductTargetMargin(init, defaultProductId) * 100)),
  );
  const [finalPrice, setFinalPrice] = useState(() =>
    initialProduct && initialProduct.basePrice > 0 ? String(Math.round(initialProduct.basePrice)) : "",
  );
  const [activateProduct, setActivateProduct] = useState(() => initialProduct?.isActive ?? false);

  const handleProductChange = (nextProductId: string) => {
    setProductId(nextProductId);
    const nextProduct = db.product.find((p) => p.id === nextProductId);
    setTargetMargin(String(Math.round(getProductTargetMargin(db, nextProductId) * 100)));
    setFinalPrice(
      nextProduct && nextProduct.basePrice > 0 ? String(Math.round(nextProduct.basePrice)) : "",
    );
    setActivateProduct(nextProduct?.isActive ?? false);
  };

  const validIngs = ings.filter((l) => l.ingredientId && Number(l.quantity) > 0);
  const stepText = steps
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n");
  const completable = canBeComplete(stepText, validIngs.length);

  const liveHpp = calculateHppBreakdown(db, {
    ingredientLines: validIngs.map((l) => ({
      id: l.key,
      ingredientId: l.ingredientId,
      quantity: Number(l.quantity),
      uomId: l.uomId,
      notes: l.notes || null,
    })),
    toolLines: tools.filter((t) => t.toolId).map((t) => ({ toolId: t.toolId, quantity: t.quantity })),
    difficultyLevel: difficulty,
    estimatedLaborMinutes: Number(minutes) || 0,
  });
  const totalHpp = liveHpp.materialCost + liveHpp.laborCost + liveHpp.toolDepreciation;
  const selectedProduct = db.product.find((p) => p.id === productId);

  const save = () => {
    if (!productId) {
      toast.error("Pilih produk");
      return;
    }
    if (complete && !completable) {
      toast.error("Resep lengkap wajib punya bahan, jumlah, dan langkah");
      return;
    }
    try {
      const rid = mutate((d) => {
        const dup = d.recipe.find(
          (r) => r.productId === productId && r.version === version && r.id !== id,
        );
        if (dup) throw new Error(`Versi ${version} sudah ada untuk produk ini`);
        const rid = id ?? uid("r");
        const data = {
          productId,
          version,
          preparationSteps: stepText,
          difficultyLevel: difficulty,
          estimatedLaborMinutes: Number(minutes) || 0,
          isComplete: complete && completable,
          updatedAt: nowIso(),
        };
        const r = d.recipe.find((x) => x.id === rid);
        if (r) Object.assign(r, data);
        else d.recipe.push({ id: rid, createdAt: nowIso(), ...data });
        d.recipeIngredient = d.recipeIngredient
          .filter((x) => x.recipeId !== rid)
          .concat(
            validIngs.map((l) => ({
              id: uid("ri"),
              recipeId: rid,
              ingredientId: l.ingredientId,
              quantity: Number(l.quantity),
              uomId: l.uomId,
              notes: l.notes || null,
            })),
          );
        d.recipeTool = d.recipeTool
          .filter((x) => x.recipeId !== rid)
          .concat(
            tools
              .filter((t) => t.toolId)
              .map((t) => ({
                id: uid("rt"),
                recipeId: rid,
                toolId: t.toolId,
                quantity: t.quantity,
              })),
          );
        const prod = d.product.find((p) => p.id === productId);
        if (prod) {
          if (finalPrice !== "") prod.basePrice = Number(finalPrice);
          prod.isActive = activateProduct;
        }
        return rid;
      });
      toast.success("Resep disimpan");
      nav({ to: "/recipes/$id", params: { id: rid }, replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const remove = () => {
    if (!id || !confirm("Hapus resep ini?")) return;
    if (db.production.some((p) => p.recipeId === id)) {
      toast.error("Resep sudah dipakai produksi, tidak bisa dihapus");
      return;
    }
    mutate((d) => {
      d.recipe = d.recipe.filter((r) => r.id !== id);
      d.recipeIngredient = d.recipeIngredient.filter((x) => x.recipeId !== id);
      d.recipeTool = d.recipeTool.filter((x) => x.recipeId !== id);
    });
    toast.success("Resep dihapus");
    nav({ to: "/kitchen", search: { tab: "resep" }, replace: true });
  };

  return (
    <AppShell
      back
      adminOnly
      title={existing ? "Edit resep" : "Resep baru"}
      bottomBar={
        <Button className="w-full py-4" onClick={save}>
          Simpan resep
        </Button>
      }
    >
      {() => (
        <div className="space-y-5 pb-6">
          <RecipeBasicInfoSection
            products={db.product}
            productId={productId}
            onProductChange={handleProductChange}
            version={version}
            onVersionChange={setVersion}
            minutes={minutes}
            onMinutesChange={setMinutes}
            difficulty={difficulty}
            onDifficultyChange={setDifficulty}
          />

          <RecipeIngredientsSection ings={ings} onChange={setIngs} />

          <RecipeStepsSection steps={steps} onChange={setSteps} />

          <RecipeToolsSection tools={tools} onChange={setTools} />

          <RecipePricingPanel
            productionType={selectedProduct?.productionType ?? ("unit" as ProductionType)}
            materialCost={liveHpp.materialCost}
            laborCost={liveHpp.laborCost}
            toolDepreciation={liveHpp.toolDepreciation}
            totalHpp={totalHpp}
            targetMargin={targetMargin}
            finalPrice={finalPrice}
            activateProduct={activateProduct}
            onTargetMarginChange={setTargetMargin}
            onFinalPriceChange={setFinalPrice}
            onActivateProductChange={setActivateProduct}
          />

          <label
            className={`flex items-center justify-between rounded-xl border bg-card p-4 ${
              completable ? "" : "opacity-60"
            }`}
          >
            <span>
              <span className="block text-sm font-semibold">Tandai resep lengkap</span>
              <span className="text-xs text-muted-foreground">
                {completable ? "Siap dipakai produksi" : "Isi bahan & langkah dulu"}
              </span>
            </span>
            <input
              type="checkbox"
              checked={complete && completable}
              disabled={!completable}
              onChange={(e) => setComplete(e.target.checked)}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>

          {existing && (
            <button type="button" onClick={remove} className="w-full py-2 text-sm text-destructive">
              Hapus resep
            </button>
          )}
        </div>
      )}
    </AppShell>
  );
}