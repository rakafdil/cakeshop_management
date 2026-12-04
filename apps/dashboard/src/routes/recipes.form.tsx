import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { useIngredients, useUomConversions, useUoms } from "@/hooks/use-ingredients";
import { useProduct, useProducts } from "@/hooks/use-products";
import { useCreateRecipe, useDeleteRecipe, useRecipe, useUpdateRecipe } from "@/hooks/use-recipes";
import { useTools } from "@/hooks/use-tools";
import { http } from "@/lib/api";
import { calculateClientHpp, type HppConversion, type HppIngredient, type HppTool } from "@/lib/recipe-hpp";
import {
  clearRecipeFormDraft,
  mergeAddedIngredient,
  mergeAddedTool,
  readRecipeFormDraft,
  writeRecipeFormDraft,
} from "@/lib/recipe-form-draft";
import { canBeComplete, targetMargin as getProductTargetMargin } from "@/lib/db/logic";
import { useDb } from "@/lib/db/store";
import type { ProductionType } from "@/lib/db/types";
import { useQuery } from "@tanstack/react-query";

export const Route = createFileRoute("/recipes/form")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    id?: string;
    productId?: string;
    addedIngredientId?: string;
    addedToolId?: string;
  } => ({
    ...(typeof s["id"] === "string" ? { id: s["id"] } : {}),
    ...(typeof s["productId"] === "string" ? { productId: s["productId"] } : {}),
    ...(typeof s["addedIngredientId"] === "string"
      ? { addedIngredientId: s["addedIngredientId"] }
      : {}),
    ...(typeof s["addedToolId"] === "string" ? { addedToolId: s["addedToolId"] } : {}),
  }),
  head: () => meta("Form Resep — Cakeshop Manager", "Tambah atau ubah resep produk."),
  component: RecipeForm,
});

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

function RecipeForm() {
  const { id, productId: preselectedProductId, addedIngredientId, addedToolId } = Route.useSearch();
  const nav = useNavigate();
  const db = useDb(); // used for live HPP preview
  const [productQ, setProductQ] = useState("");

  const { data: existing, isLoading: isLoadingRecipe } = useRecipe(id);
  const createRecipe = useCreateRecipe();
  const updateRecipe = useUpdateRecipe();
  const deleteRecipe = useDeleteRecipe();

  const { products: searchedProducts, isLoading: isSearchingProducts } = useProducts({
    pageSize: 5,
    ...(productQ.trim() ? { q: productQ.trim() } : {}),
  });

  // Data for client-side HPP preview
  const ingredientsQuery = useIngredients({ pageSize: 100 });
  const toolsQuery = useTools({ pageSize: 100 });
  useUoms({ pageSize: 100 }); // warm cache for sections
  const uomConversionsQuery = useUomConversions({ pageSize: 200 });
  const laborRatesQuery = useQuery({
    queryKey: ["labor-rates", "latest"],
    queryFn: async () => {
      const r = await http.get<{
        data: { ratePerHour: string | number; effectiveDate?: string; createdAt?: string }[];
      }>("/labor-rates", { params: { page: 1, pageSize: 20 } });
      return r.data.data;
    },
    staleTime: 1000 * 60 * 10,
  });

  const defaultProductId =
    existing?.productId ?? preselectedProductId ?? searchedProducts[0]?.id ?? "";
  const [productId, setProductId] = useState(defaultProductId);
  const { product: fetchedSelectedProduct } = useProduct(productId || undefined);
  const products = useMemo(() => {
    const list = [...searchedProducts];
    if (fetchedSelectedProduct && !list.some((p) => p.id === fetchedSelectedProduct.id))
      list.unshift(fetchedSelectedProduct);
    return list;
  }, [searchedProducts, fetchedSelectedProduct]);

  const [version, setVersion] = useState("1.0");
  const [difficulty, setDifficulty] = useState(3);
  const [minutes, setMinutes] = useState("60");
  const [riskBufferPercentage, setRiskBufferPercentage] = useState(() =>
    String(Math.round((db.riskBufferPercentage ?? 0.1) * 100)),
  );
  const [steps, setSteps] = useState<string[]>([""]);
  const [ings, setIngs] = useState<IngLine[]>([]);
  const [tools, setTools] = useState<ToolLine[]>([]);
  const [complete, setComplete] = useState(false);
  const [targetMargin, setTargetMargin] = useState("40");
  const [finalPrice, setFinalPrice] = useState("");
  const [activateProduct, setActivateProduct] = useState(false);
  const [initialized, setInitialized] = useState(!id);
  const [resolvedIngredients, setResolvedIngredients] = useState<Record<string, any>>({});
  const [resolvedTools, setResolvedTools] = useState<Record<string, any>>({});

  const hydratedRef = useRef(false);
  const justHydratedRef = useRef(false);
  const pendingAddedRef = useRef<{ ingredientId?: string; toolId?: string } | null>(null);
  const draftWasRestoredRef = useRef(false);

  const applyDraft = (draft: any) => {
    if (draft.productId) setProductId(draft.productId);
    if (draft.version) setVersion(draft.version);
    if (typeof draft.difficulty === "number") setDifficulty(draft.difficulty);
    if (draft.minutes != null) setMinutes(String(draft.minutes));
    if (draft.riskBufferPercentage != null)
      setRiskBufferPercentage(String(draft.riskBufferPercentage));
    if (Array.isArray(draft.steps) && draft.steps.length > 0) setSteps(draft.steps);
    if (Array.isArray(draft.ings)) setIngs(draft.ings);
    if (Array.isArray(draft.tools)) setTools(draft.tools);
    if (typeof draft.complete === "boolean") setComplete(draft.complete);
    if (draft.targetMargin != null) setTargetMargin(String(draft.targetMargin));
    if (draft.finalPrice != null) setFinalPrice(String(draft.finalPrice));
    if (typeof draft.activateProduct === "boolean") setActivateProduct(draft.activateProduct);
  };

  const mergeAddedItems = (ingredientId?: string, toolId?: string) => {
    if (ingredientId) {
      setIngs((prev) =>
        mergeAddedIngredient(prev, ingredientId, (iid) => ({
          key: uid("l"),
          ingredientId: iid,
          quantity: "",
          uomId: "",
          notes: "",
        })),
      );
    }
    if (toolId) {
      setTools((prev) =>
        mergeAddedTool(prev, toolId, (tid) => ({ key: uid("t"), toolId: tid, quantity: 1 })),
      );
    }
  };

  // Mount: restore draft (and merge added ingredient/tool) before persisting
  useEffect(() => {
    if (hydratedRef.current) return;
    let restored = false;
    const draft = readRecipeFormDraft(sessionStorage, id);
    if (draft) {
      applyDraft(draft);
      restored = true;
    }

    if (restored) {
      draftWasRestoredRef.current = true;
      mergeAddedItems(addedIngredientId, addedToolId);
      setInitialized(true);
      hydratedRef.current = true;
      justHydratedRef.current = true;
    } else if (!id) {
      mergeAddedItems(addedIngredientId, addedToolId);
      setInitialized(true);
      hydratedRef.current = true;
      justHydratedRef.current = true;
    } else {
      // Edit mode, no matching draft: let API init load, then merge added items
      if (addedIngredientId || addedToolId) {
        pendingAddedRef.current = {
          ...(addedIngredientId ? { ingredientId: addedIngredientId } : {}),
          ...(addedToolId ? { toolId: addedToolId } : {}),
        };
      }
      hydratedRef.current = true;
      justHydratedRef.current = true;
    }

    if (addedIngredientId || addedToolId) {
      nav({
        search: (prev: Record<string, unknown>) => {
          const { addedIngredientId: _a, addedToolId: _b, ...rest } = prev;
          return rest;
        },
        replace: true,
      } as never);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialize from loaded recipe (edit mode, no draft restored)
  useEffect(() => {
    if (!id || !existing || initialized) return;
    setProductId(existing.productId);
    setVersion(existing.version ?? "1.0");
    setDifficulty(existing.difficultyLevel ?? 3);
    setMinutes(String(existing.estimatedLaborMinutes ?? 60));
    const pct = Number(existing.riskBufferPercentage ?? db.riskBufferPercentage ?? 0.1);
    setRiskBufferPercentage(String(Math.round(pct * 10000) / 100));
    setSteps(
      existing.preparationSteps ? existing.preparationSteps.split("\n").filter(Boolean) : [""],
    );
    setIngs(
      (existing.ingredients ?? []).map((x: any) => ({
        key: x.id ?? uid("l"),
        ingredientId: x.ingredientId,
        quantity: String(x.quantity ?? ""),
        uomId: x.uomId ?? "",
        notes: x.notes ?? "",
      })),
    );
    setTools(
      (existing.tools ?? []).map((x: any) => ({
        key: x.id ?? uid("t"),
        toolId: x.toolId,
        quantity: Number(x.quantity ?? 1),
      })),
    );
    setComplete(Boolean(existing.isComplete));
    setTargetMargin(String(Math.round(getProductTargetMargin(db, existing.productId) * 100)));
    setInitialized(true);
    hydratedRef.current = true;
    justHydratedRef.current = true;
    const pending = pendingAddedRef.current;
    if (pending) {
      pendingAddedRef.current = null;
      mergeAddedItems(pending.ingredientId, pending.toolId);
    }
  }, [id, existing, initialized, db]);

  // Initialize defaults for new recipe when product is known
  useEffect(() => {
    if (id) return;
    if (!productId && defaultProductId) setProductId(defaultProductId);
  }, [id, productId, defaultProductId]);

  useEffect(() => {
    if (!productId) return;
    const p = products.find((x) => x.id === productId) ?? fetchedSelectedProduct;
    if (!p) return;
    if (draftWasRestoredRef.current) return;
    if (finalPrice === "" && Number(p.basePrice) > 0)
      setFinalPrice(String(Math.round(Number(p.basePrice))));
    setTargetMargin((prev) =>
      prev === "40" ? String(Math.round(getProductTargetMargin(db, productId) * 100)) : prev,
    );
    setActivateProduct((prev) => (prev ? prev : Boolean(p.isActive)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, products, fetchedSelectedProduct]);

  // Persist draft (skip first render after hydration to avoid overwriting with defaults)
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (justHydratedRef.current) {
      justHydratedRef.current = false;
      return;
    }
    writeRecipeFormDraft(sessionStorage, {
      id: id ?? null,
      productId,
      version,
      difficulty,
      minutes,
      riskBufferPercentage,
      steps,
      ings,
      tools,
      complete,
      targetMargin,
      finalPrice,
      activateProduct,
    });
  }, [
    id,
    productId,
    version,
    difficulty,
    minutes,
    riskBufferPercentage,
    steps,
    ings,
    tools,
    complete,
    targetMargin,
    finalPrice,
    activateProduct,
  ]);

  const handleProductChange = (nextProductId: string) => {
    setProductId(nextProductId);
    const nextProduct = products.find((p) => p.id === nextProductId);
    setTargetMargin(String(Math.round(getProductTargetMargin(db, nextProductId) * 100)));
    setFinalPrice(
      nextProduct && Number(nextProduct.basePrice) > 0
        ? String(Math.round(Number(nextProduct.basePrice)))
        : "",
    );
    setActivateProduct(nextProduct?.isActive ?? false);
  };

  const validIngs = ings.filter((l) => l.ingredientId && Number(l.quantity) > 0);
  const stepText = steps
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n");
  const completable = canBeComplete(stepText, validIngs.length);

  const ingredientsById = useMemo(() => {
    const m = new Map<string, HppIngredient>();
    for (const i of ingredientsQuery.data?.data ?? []) m.set(i.id, i);
    for (const l of existing?.ingredients ?? [])
      if (l.ingredient) m.set(l.ingredient.id, l.ingredient as any);
    for (const i of Object.values(resolvedIngredients)) if (i?.id) m.set(i.id, i);
    return m;
  }, [ingredientsQuery.data, existing?.ingredients, resolvedIngredients]);

  const toolsById = useMemo(() => {
    const m = new Map<string, HppTool>();
    for (const t of toolsQuery.data?.data ?? []) m.set(t.id, t);
    for (const l of existing?.tools ?? []) if (l.tool) m.set(l.tool.id, l.tool as any);
    for (const t of Object.values(resolvedTools)) if (t?.id) m.set(t.id, t);
    return m;
  }, [toolsQuery.data, existing?.tools, resolvedTools]);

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

  const riskBufferDecimal = Math.min(1, Math.max(0, (Number(riskBufferPercentage) || 0) / 100));
  const liveHpp = useMemo(
    () =>
      calculateClientHpp({
        ings: validIngs,
        tools,
        ingredientsById,
        toolsById,
        conversions: (uomConversionsQuery.data?.data ?? []) as HppConversion[],
        laborRatePerHour,
        difficulty,
        estimatedLaborMinutes: Number(minutes) || 0,
        riskBufferPercentage: riskBufferDecimal,
      }),
    [
      validIngs,
      tools,
      ingredientsById,
      toolsById,
      uomConversionsQuery.data,
      laborRatePerHour,
      difficulty,
      minutes,
      riskBufferDecimal,
    ],
  );
  const totalHpp = liveHpp.hpp;
  const selectedProduct = products.find((p) => p.id === productId) ?? fetchedSelectedProduct;

  const returnTo = `/recipes/form${
    id
      ? `?id=${encodeURIComponent(id)}`
      : preselectedProductId
        ? `?productId=${encodeURIComponent(preselectedProductId)}`
        : ""
  }`;

  const isSaving = createRecipe.isPending || updateRecipe.isPending;

  const save = async () => {
    if (!productId) {
      toast.error("Pilih produk");
      return;
    }
    if (complete && !completable) {
      toast.error("Resep lengkap wajib punya bahan, jumlah, dan langkah");
      return;
    }

    const targetMarginPct = Math.min(0.99, Math.max(0, (Number(targetMargin) || 0) / 100));
    const payload = {
      productId,
      version,
      preparationSteps: stepText,
      difficultyLevel: difficulty,
      estimatedLaborMinutes: String(Number(minutes) || 0),
      riskBufferPercentage: riskBufferDecimal.toFixed(4),
      targetMarginPercentage: targetMarginPct.toFixed(4),
      finalBasePrice: String(Math.max(0, Number(finalPrice) || 0)),
      activateProduct,
      isComplete: complete && completable,
      ingredients: validIngs.map((l) => ({
        ingredientId: l.ingredientId,
        quantity: String(Number(l.quantity)),
        uomId: l.uomId,
        notes: l.notes || null,
      })),
      tools: tools.filter((t) => t.toolId).map((t) => ({ toolId: t.toolId, quantity: t.quantity })),
    };

    try {
      const saved = id
        ? await updateRecipe.mutateAsync({ id, body: payload })
        : await createRecipe.mutateAsync(payload);
      clearRecipeFormDraft(sessionStorage);
      toast.success("Resep disimpan");
      nav({ to: "/recipes/$id", params: { id: saved.id }, replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const remove = async () => {
    if (!id || !confirm("Hapus resep ini?")) return;
    try {
      await deleteRecipe.mutateAsync(id);
      clearRecipeFormDraft(sessionStorage);
      toast.success("Resep dihapus");
      nav({ to: "/kitchen", search: { tab: "resep" }, replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const loading = Boolean(id) && (isLoadingRecipe || !initialized);

  return (
    <AppShell
      back
      adminOnly
      title={existing ? "Edit resep" : "Resep baru"}
      bottomBar={
        <Button className="w-full py-4" onClick={() => void save()} disabled={isSaving || loading}>
          {isSaving ? "Menyimpan..." : "Simpan resep"}
        </Button>
      }
    >
      {() =>
        loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Memuat resep...</div>
        ) : (
          <div className="space-y-5 pb-6">
            <RecipeBasicInfoSection
              products={products}
              productId={productId}
              onProductChange={handleProductChange}
              version={version}
              onVersionChange={setVersion}
              minutes={minutes}
              onMinutesChange={setMinutes}
              riskBufferPercentage={riskBufferPercentage}
              onRiskBufferPercentageChange={setRiskBufferPercentage}
              difficulty={difficulty}
              onDifficultyChange={setDifficulty}
              onProductSearch={setProductQ}
              isSearchingProducts={isSearchingProducts}
            />

            <RecipeIngredientsSection
              ings={ings}
              onChange={setIngs}
              returnTo={returnTo}
              onResolvedIngredients={setResolvedIngredients}
            />

            <RecipeStepsSection steps={steps} onChange={setSteps} />

            <RecipeToolsSection
              tools={tools}
              onChange={setTools}
              returnTo={returnTo}
              onResolvedTools={setResolvedTools}
            />

            <RecipePricingPanel
              productionType={selectedProduct?.productionType ?? ("unit" as ProductionType)}
              materialCost={liveHpp.materialCost}
              laborCost={liveHpp.laborCost}
              toolDepreciation={liveHpp.toolDepreciation}
              riskBuffer={liveHpp.riskBuffer}
              totalHpp={totalHpp}
              complexityMultiplier={liveHpp.complexityMultiplier}
              difficultyLevel={difficulty}
              estimatedLaborMinutes={Number(minutes) || 0}
              laborRatePerHour={laborRatePerHour}
              riskBufferPercentage={riskBufferDecimal}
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
              <button
                type="button"
                onClick={() => void remove()}
                className="w-full py-2 text-sm text-destructive"
              >
                Hapus resep
              </button>
            )}
          </div>
        )
      }
    </AppShell>
  );
}
