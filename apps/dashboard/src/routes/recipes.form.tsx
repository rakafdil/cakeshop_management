import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Camera, Loader2, ScanLine } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell, Button, Card, SectionTitle, meta } from "@/components/app-shell";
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
import { useScanRecipe } from "@/hooks/use-ai";
import { http } from "@/lib/api";
import { compressImageFile } from "@/lib/image/compress-image";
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
  const uomsQuery = useUoms({ pageSize: 100 });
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
  const [scanWarnings, setScanWarnings] = useState<string[]>([]);
  const scanRecipe = useScanRecipe();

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

  const applyScanResult = (scan: any) => {
    setScanWarnings(Array.isArray(scan?.warnings) ? scan.warnings : []);
    if (scan?.estimatedLaborMinutes) setMinutes(String(scan.estimatedLaborMinutes));
    if (Array.isArray(scan?.steps) && scan.steps.length > 0) {
      setSteps(scan.steps.map((s: string) => String(s)));
    }
    const allUoms = uomsQuery.data?.data ?? [];
    const findUomIdBySymbol = (sym?: string) => {
      if (!sym) return "";
      const n = sym.trim().toLowerCase();
      return allUoms.find((u: any) => String(u.symbol).toLowerCase() === n || String(u.name).toLowerCase() === n)?.id ?? "";
    };
    if (Array.isArray(scan?.ingredients) && scan.ingredients.length > 0) {
      const mapped: IngLine[] = scan.ingredients.map((i: any) => {
        const uomSymbol = i?.uomSymbol ? String(i.uomSymbol) : i?.priceEstimate?.suggestedUomSymbol;
        const scannedUomId = typeof i?.uomId === "string" && allUoms.some((u: any) => u.id === i.uomId) ? String(i.uomId) : "";
        const uomId = scannedUomId || findUomIdBySymbol(uomSymbol);
        const matchedUom = allUoms.find((u: any) => u.id === uomId);
        return {
          key: uid("l"),
          ingredientId: i?.match?.status === "existing" ? String(i.match.id ?? "") : "",
          ingredientName: String(i?.name ?? ""),
          quantity: i?.quantity != null ? String(i.quantity) : "",
          uomId,
          uomSymbol: matchedUom?.symbol ? String(matchedUom.symbol) : uomSymbol ? String(uomSymbol) : undefined,
          notes: i?.notes ? String(i.notes) : "",
          isNew: i?.match?.status !== "existing",
          aiConfidence: i?.confidence ?? i?.priceEstimate?.confidence,
          standardReferencePrice:
            i?.priceEstimate?.type === "ingredient" ? String(i.priceEstimate.suggestedPriceTotal ?? "") : undefined,
          standardPurchaseQty:
            i?.priceEstimate?.type === "ingredient" ? String(i.priceEstimate.suggestedPriceQty ?? "1") : undefined,
          purchaseUomId:
            allUoms.find((u: any) => {
              const symbol = i?.priceEstimate?.suggestedUomSymbol;
              return symbol && (String(u.symbol).toLowerCase() === String(symbol).trim().toLowerCase() ||
                String(u.name).toLowerCase() === String(symbol).trim().toLowerCase());
            })?.id,
          purchaseUomSymbol:
            i?.priceEstimate?.type === "ingredient" ? String(i.priceEstimate.suggestedUomSymbol ?? "") : undefined,
          ...(i?.uomConversion?.factor
            ? {
                uomConversion: {
                  ...(i.uomConversion.fromUomId ? { fromUomId: String(i.uomConversion.fromUomId) } : uomId ? { fromUomId: uomId } : {}),
                  ...(i.uomConversion.fromUomSymbol ? { fromUomSymbol: String(i.uomConversion.fromUomSymbol) } : uomSymbol ? { fromUomSymbol: String(uomSymbol) } : {}),
                  ...(i.uomConversion.toUomId ? { toUomId: String(i.uomConversion.toUomId) } : {}),
                  ...(i.uomConversion.toUomSymbol ? { toUomSymbol: String(i.uomConversion.toUomSymbol) } : {}),
                  factor: String(i.uomConversion.factor),
                  ...(i.uomConversion.confidence ? { confidence: i.uomConversion.confidence } : {}),
                  ...(i.uomConversion.note ? { note: String(i.uomConversion.note) } : {}),
                },
              }
            : {}),
        };
      });
      setIngs(mapped);
    }
    if (Array.isArray(scan?.tools) && scan.tools.length > 0) {
      const mapped: ToolLine[] = scan.tools.map((t: any) => ({
        key: uid("t"),
        toolId: t?.match?.status === "existing" ? String(t.match.id ?? "") : "",
        toolName: String(t?.name ?? ""),
        quantity: Number(t?.quantity ?? 1) || 1,
        isNew: t?.match?.status !== "existing",
        aiConfidence: t?.confidence ?? t?.priceEstimate?.confidence,
        purchaseCost: t?.priceEstimate?.type === "tool" ? String(t.priceEstimate.suggestedPurchaseCost ?? "") : undefined,
        usefulLife: t?.priceEstimate?.type === "tool" ? Number(t.priceEstimate.suggestedUsefulLife ?? 1) || 1 : undefined,
      }));
      setTools(mapped);
    }
  };

  const onScanFile = async (file: File | null) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      const result = await scanRecipe.mutateAsync(compressed);
      applyScanResult(result);
      toast.success("Resep berhasil dibaca. Cek dan edit sebelum simpan.");
    } catch (e) {
      toast.error((e as Error).message || "Gagal scan resep");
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

  const validIngs = ings.filter(
    (l) => (l.ingredientId || l.ingredientName?.trim()) && Number(l.quantity) > 0 && (l.uomId || l.uomSymbol),
  );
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
  const hppIngs = ings
    .filter((l) => (l.ingredientId || l.ingredientName?.trim()) && Number(l.quantity) > 0)
    .map((l) => ({
      ...(l.ingredientId ? { ingredientId: l.ingredientId } : {}),
      key: l.key,
      quantity: l.quantity,
      uomId:
        l.uomId ||
        uomsQuery.data?.data?.find(
          (u: any) =>
            u.symbol.toLowerCase() === l.uomSymbol?.trim().toLowerCase() ||
            u.name.toLowerCase() === l.uomSymbol?.trim().toLowerCase(),
        )?.id ||
        l.purchaseUomId ||
        "",
      ...(l.purchaseUomId || l.uomConversion?.toUomId || l.uomId
        ? { purchaseUomId: l.purchaseUomId || l.uomConversion?.toUomId || l.uomId }
        : {}),
      ...(l.standardReferencePrice ? { standardReferencePrice: l.standardReferencePrice } : {}),
      ...(l.standardPurchaseQty ? { standardPurchaseQty: l.standardPurchaseQty } : {}),
      ...(l.uomConversion?.factor
        ? {
            uomConversion: {
              ...(l.uomConversion.fromUomId ? { fromUomId: l.uomConversion.fromUomId } : {}),
              ...(l.uomConversion.toUomId ? { toUomId: l.uomConversion.toUomId } : {}),
              factor: l.uomConversion.factor,
            },
          }
        : {}),
    }));
  const hppTools = tools.map((t) => ({
    ...(t.toolId ? { toolId: t.toolId } : {}),
    ...(t.purchaseCost ? { purchaseCost: t.purchaseCost } : {}),
    ...(t.usefulLife ? { usefulLife: t.usefulLife } : {}),
    quantity: t.quantity,
  }));
  const liveHpp = useMemo(
    () =>
      calculateClientHpp({
        ings: hppIngs,
        tools: hppTools,
        ingredientsById,
        toolsById,
        conversions: (uomConversionsQuery.data?.data ?? []) as HppConversion[],
        laborRatePerHour,
        difficulty,
        estimatedLaborMinutes: Number(minutes) || 0,
        riskBufferPercentage: riskBufferDecimal,
      }),
    [
      hppIngs,
      hppTools,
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
    if (validIngs.some((l) => Number(l.standardReferencePrice) > 0 && !(Number(l.standardPurchaseQty ?? 1) > 0))) {
      toast.error("Isi kemasan untuk harga bahan harus lebih dari 0");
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
        ...(l.ingredientId ? { ingredientId: l.ingredientId } : { ingredientName: l.ingredientName?.trim() }),
        quantity: String(Number(l.quantity)),
        ...(l.uomId ? { uomId: l.uomId } : {}),
        ...(l.uomSymbol ? { uomSymbol: l.uomSymbol } : {}),
        notes: l.notes || null,
        ...(Number(l.standardReferencePrice) > 0
          ? {
              standardReferencePrice: String(
                Number(l.standardReferencePrice) / Math.max(1e-9, Number(l.standardPurchaseQty ?? 1)),
              ),
              standardPurchaseQty: String(Number(l.standardPurchaseQty ?? 1)),
            }
          : {}),
        ...(l.uomConversion?.factor && Number(l.uomConversion.factor) > 0
          ? {
              uomConversion: {
                ...(l.uomConversion.fromUomId ? { fromUomId: l.uomConversion.fromUomId } : {}),
                ...(l.uomConversion.fromUomSymbol || l.uomSymbol ? { fromUomSymbol: l.uomConversion.fromUomSymbol || l.uomSymbol } : {}),
                ...(l.uomConversion.toUomId ? { toUomId: l.uomConversion.toUomId } : {}),
                ...(l.uomConversion.toUomSymbol ? { toUomSymbol: l.uomConversion.toUomSymbol } : {}),
                conversionFactor: String(Number(l.uomConversion.factor)),
                ...(l.uomConversion.note ? { note: l.uomConversion.note } : {}),
              },
            }
          : {}),
      })),
      tools: tools
        .filter((t) => t.toolId || t.toolName?.trim())
        .map((t) => ({
          ...(t.toolId ? { toolId: t.toolId } : { toolName: t.toolName?.trim() }),
          quantity: t.quantity || 1,
          ...(t.purchaseCost ? { purchaseCost: String(Number(t.purchaseCost)) } : {}),
          ...(t.usefulLife ? { usefulLife: Math.max(1, Math.round(Number(t.usefulLife))) } : {}),
        })),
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
            <Card className="space-y-3 p-4">
              <SectionTitle
                action={
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm font-medium hover:bg-muted">
                    {scanRecipe.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                    {scanRecipe.isPending ? "Membaca..." : "Scan Foto Resep"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      disabled={scanRecipe.isPending}
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        void onScanFile(f);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                }
              >
                <span className="inline-flex items-center gap-2"><ScanLine className="h-4 w-4" /> Autofill dari Foto (AI)</span>
              </SectionTitle>
              <p className="text-xs text-muted-foreground">
                Upload foto resep/catatan. AI akan mengekstrak bahan, alat, langkah, dan estimasi harga/lifespan. Cek kembali sebelum simpan.
              </p>
              {scanWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <div className="font-medium mb-1">Perlu dicek:</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {scanWarnings.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              )}
            </Card>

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
              productBatchSize={
                selectedProduct?.productionType === "batch"
                  ? Number((selectedProduct as Record<string, unknown>)["batchSize"] ?? 1)
                  : 1
              }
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
