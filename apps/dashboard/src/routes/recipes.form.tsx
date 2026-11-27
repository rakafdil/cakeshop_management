import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AppShell,
  Button,
  Card,
  Field,
  SectionTitle,
  inputCls,
  meta,
} from "@/components/app-shell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { rupiah } from "@/lib/db/labels";
import { calculateHppBreakdown, canBeComplete, nowIso, recommendedPrice, targetMargin, uid } from "@/lib/db/logic";
import { getDb, mutate, useDb } from "@/lib/db/store";
import { ingredientsApi, uomsApi } from "@/lib/endpoints/ingredients";

export const Route = createFileRoute("/recipes/form")({
  validateSearch: (s: Record<string, unknown>): { id?: string; productId?: string } => ({
    ...(typeof s["id"] === "string" ? { id: s["id"] } : {}),
    ...(typeof s["productId"] === "string" ? { productId: s["productId"] } : {}),
  }),
  head: () => meta("Form Resep — Cakeshop Manager", "Tambah atau ubah resep produk."),
  component: RecipeForm,
});

type IngLine = {
  key: string;
  ingredientId: string;
  quantity: string;
  uomId: string;
  notes: string;
};
type ToolLine = { key: string; toolId: string; quantity: number };

function RecipeForm() {
  const { id, productId: preselectedProductId } = Route.useSearch();
  const db = useDb();
  const nav = useNavigate();
  const existing = id ? getDb().recipe.find((r) => r.id === id) : undefined;
  const init = getDb();
  const defaultProductId = existing?.productId ?? preselectedProductId ?? init.product[0]?.id ?? "";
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

  // Quick-add ingredient state
  const [showAddIng, setShowAddIng] = useState(false);
  const [newIngName, setNewIngName] = useState("");
  const [newIngUomId, setNewIngUomId] = useState(getDb().uom[0]?.id ?? "kg");
  const [newIngPrice, setNewIngPrice] = useState("");
  const [savingIng, setSavingIng] = useState(false);

  // Quick-add tool state
  const [showAddTool, setShowAddTool] = useState(false);
  const [newToolName, setNewToolName] = useState("");
  const [newToolCost, setNewToolCost] = useState("");
  const [newToolLife, setNewToolLife] = useState("100");
  const [savingTool, setSavingTool] = useState(false);

  const saveNewIngredient = async () => {
    const name = newIngName.trim();
    const price = Number(newIngPrice);
    if (!name) { toast.error("Nama bahan wajib diisi"); return; }
    if (!newIngUomId) { toast.error("Pilih satuan beli"); return; }
    if (!Number.isFinite(price) || price <= 0) { toast.error("Harga harus lebih dari 0"); return; }
    setSavingIng(true);
    try {
      let newId!: string;
      let apiOk = false;
      // Try API first
      try {
        const created = await ingredientsApi.create({
          name,
          purchaseUomId: newIngUomId,
          currentStock: "0",
          minimumStock: "0",
          isActive: true,
        });
        newId = created.id;
        await ingredientsApi.addPrice(newId, { price: String(price) });
        apiOk = true;
      } catch {
        apiOk = false;
      }
      if (!apiOk && !newId) {
        newId = uid("ing");
      }
      if (!newId) newId = uid("ing");
      // sync to local store
      mutate((d) => {
        if (!d.ingredient.some((x) => x.id === newId)) {
          d.ingredient.push({
            id: newId,
            name,
            purchaseUomId: newIngUomId,
            currentStock: 0,
            minimumStock: 0,
            isActive: true,
            createdAt: nowIso(),
          });
        }
        if (!d.ingredientPriceHistory.some((x) => x.ingredientId === newId && x.price === price)) {
          d.ingredientPriceHistory.push({
            id: uid("iph"),
            ingredientId: newId,
            price,
            previousPrice: null,
            changedAt: nowIso(),
          });
        }
      });
      setIngs((prev) => [
        ...prev,
        {
          key: uid("l"),
          ingredientId: newId,
          quantity: "",
          uomId: compatibleUoms(newId)[0]?.id ?? newIngUomId,
          notes: "",
        },
      ]);
      setNewIngName("");
      setNewIngPrice("");
      setShowAddIng(false);
      toast.success("Bahan baru ditambahkan");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSavingIng(false);
    }
  };

  const saveNewTool = async () => {
    const name = newToolName.trim();
    const cost = Number(newToolCost);
    const life = Number(newToolLife);
    if (!name) { toast.error("Nama alat wajib diisi"); return; }
    if (!Number.isFinite(cost) || cost <= 0) { toast.error("Biaya pembelian harus lebih dari 0"); return; }
    if (!Number.isFinite(life) || life <= 0 || !Number.isInteger(life)) { toast.error("Masa pakai harus bilangan bulat > 0"); return; }
    setSavingTool(true);
    try {
      const newId = uid("tool");
      mutate((d) => {
        d.tool.push({
          id: newId,
          name,
          purchaseCost: cost,
          usefulLife: life,
        });
      });
      setTools((prev) => [
        ...prev,
        { key: uid("t"), toolId: newId, quantity: 1 },
      ]);
      setNewToolName("");
      setNewToolCost("");
      setNewToolLife("100");
      setShowAddTool(false);
      toast.success("Alat baru ditambahkan");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSavingTool(false);
    }
  };

  const compatibleUoms = (ingredientId: string) => {
    const ing = db.ingredient.find((i) => i.id === ingredientId);
    const type = db.uom.find((u) => u.id === ing?.purchaseUomId)?.type;
    return db.uom.filter((u) => u.type === type);
  };
  const validIngs = ings.filter((l) => l.ingredientId && Number(l.quantity) > 0);
  const stepText = steps
    .map((s) => s.trim())
    .filter(Boolean)
    .join("\n");
  const completable = canBeComplete(stepText, validIngs.length);

  // Live HPP breakdown from draft state
  const liveHpp = calculateHppBreakdown(db, {
    ingredientLines: validIngs.map((l) => ({ id: l.key, ingredientId: l.ingredientId, quantity: Number(l.quantity), uomId: l.uomId, notes: l.notes || null })),
    toolLines: tools.filter((t) => t.toolId).map((t) => ({ toolId: t.toolId, quantity: t.quantity })),
    difficultyLevel: difficulty,
    estimatedLaborMinutes: Number(minutes) || 0,
  });
  const selectedProduct = db.product.find((p) => p.id === productId);
  const margin = targetMargin(db, productId);
  const recPrice = liveHpp.hpp > 0 ? recommendedPrice(liveHpp.hpp, margin) : null;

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
        return rid;
      });
      toast.success("Resep disimpan");
      nav({ to: "/recipes/$id", params: { id: rid }, replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const remove = () => {
    if (!id || !confirm("Hapus resep ini?")) return;    if (db.production.some((p) => p.recipeId === id)) {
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
          <Field label="Produk">
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className={inputCls}
            >
              {db.product.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Versi">
              <input
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Waktu kerja (menit)">
              <input
                type="number"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>
          <Field label={`Tingkat kesulitan: ${difficulty}/5`}>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  onClick={() => setDifficulty(n)}
                  className={`rounded-xl border py-2.5 text-sm font-semibold ${n <= difficulty ? "border-accent bg-accent text-accent-foreground" : "bg-card"}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </Field>

          <SectionTitle
            action={
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowAddIng(true)}
                  className="flex items-center gap-1 text-sm font-medium text-accent"
                >
                  <Plus className="h-4 w-4" />
                  Bahan baru
                </button>
                <button
                  onClick={() => {
                    const first = db.ingredient[0];
                    setIngs([
                      ...ings,
                      {
                        key: uid("l"),
                        ingredientId: first?.id ?? "",
                        quantity: "",
                        uomId: compatibleUoms(first?.id ?? "")[0]?.id ?? "g",
                        notes: "",
                      },
                    ]);
                  }}
                  className="flex items-center gap-1 text-sm font-medium text-accent"
                >
                  <Plus className="h-4 w-4" />
                  Bahan
                </button>
              </div>
            }
          >
            Bahan
          </SectionTitle>
          <div className="-mt-2 space-y-2.5">
            {ings.length === 0 && <p className="text-sm text-muted-foreground">Belum ada bahan.</p>}
            {ings.map((l) => (
              <Card key={l.key} className="space-y-2.5 p-3">
                <div className="flex gap-2">
                  <select
                    value={l.ingredientId}
                    className={`${inputCls} flex-1`}
                    onChange={(e) =>
                      setIngs(
                        ings.map((x) =>
                          x.key === l.key
                            ? {
                                ...x,
                                ingredientId: e.target.value,
                                uomId: compatibleUoms(e.target.value)[0]?.id ?? x.uomId,
                              }
                            : x,
                        ),
                      )
                    }
                  >
                    {db.ingredient.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => setIngs(ings.filter((x) => x.key !== l.key))}
                    className="px-2"
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    placeholder="Jumlah"
                    value={l.quantity}
                    onChange={(e) =>
                      setIngs(
                        ings.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x)),
                      )
                    }
                    className={`${inputCls} flex-1`}
                  />
                  <select
                    value={l.uomId}
                    onChange={(e) =>
                      setIngs(
                        ings.map((x) => (x.key === l.key ? { ...x, uomId: e.target.value } : x)),
                      )
                    }
                    className={`${inputCls} flex-1`}
                  >
                    {compatibleUoms(l.ingredientId).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.symbol}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  placeholder="Catatan (opsional)"
                  value={l.notes}
                  onChange={(e) =>
                    setIngs(
                      ings.map((x) => (x.key === l.key ? { ...x, notes: e.target.value } : x)),
                    )
                  }
                  className={inputCls}
                />
              </Card>
            ))}
          </div>

          <SectionTitle
            action={
              <button
                onClick={() => setSteps([...steps, ""])}
                className="flex items-center gap-1 text-sm font-medium text-accent"
              >
                <Plus className="h-4 w-4" />
                Langkah
              </button>
            }
          >
            Langkah
          </SectionTitle>
          <div className="-mt-2 space-y-2">
            {steps.map((s, i) => (
              <div key={i} className="flex gap-2">
                <span className="mt-3 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {i + 1}
                </span>
                <textarea
                  rows={2}
                  value={s}
                  onChange={(e) => setSteps(steps.map((x, j) => (j === i ? e.target.value : x)))}
                  className={`${inputCls} flex-1`}
                  placeholder="Tulis langkah…"
                />
                <button onClick={() => setSteps(steps.filter((_, j) => j !== i))} className="px-1">
                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                </button>
              </div>
            ))}
          </div>

          <SectionTitle
            action={
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowAddTool(true)}
                  className="flex items-center gap-1 text-sm font-medium text-accent"
                >
                  <Plus className="h-4 w-4" />
                  Alat baru
                </button>
                <button
                  onClick={() =>
                    setTools([...tools, { key: uid("t"), toolId: db.tool[0]?.id ?? "", quantity: 1 }])
                  }
                  className="flex items-center gap-1 text-sm font-medium text-accent"
                >
                  <Plus className="h-4 w-4" />
                  Alat
                </button>
              </div>
            }
          >
            Alat
          </SectionTitle>
          <div className="-mt-2 space-y-2">
            {tools.map((t) => (
              <div key={t.key} className="flex gap-2">
                <select
                  value={t.toolId}
                  onChange={(e) =>
                    setTools(
                      tools.map((x) => (x.key === t.key ? { ...x, toolId: e.target.value } : x)),
                    )
                  }
                  className={`${inputCls} flex-3`}
                >
                  {db.tool.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={t.quantity}
                  onChange={(e) =>
                    setTools(
                      tools.map((x) =>
                        x.key === t.key ? { ...x, quantity: Number(e.target.value) } : x,
                      ),
                    )
                  }
                  className={`${inputCls} flex-1 text=center`}
                />
                <button
                  onClick={() => setTools(tools.filter((x) => x.key !== t.key))}
                  className="px-1"
                >
                  <Trash2 className="h-4 w-4 text-muted-foreground" />
                </button>
              </div>
            ))}
          </div>

          <Card className="space-y-1 bg-secondary/50">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Simulasi HPP</p>
            {liveHpp.hpp === 0 ? (
              <p className="text-xs text-muted-foreground">Tambahkan bahan dengan kuantitas untuk melihat perkiraan HPP.</p>
            ) : (
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-2 text-muted-foreground">
                  <span>Bahan baku</span><span>{rupiah(liveHpp.materialCost)}</span>
                </div>
                <div className="flex justify-between gap-2 text-muted-foreground">
                  <span>Tenaga kerja ({Number(minutes) || 0} mnt)</span><span>{rupiah(liveHpp.laborCost)}</span>
                </div>
                {liveHpp.toolDepreciation > 0 && (
                  <div className="flex justify-between gap-2 text-muted-foreground">
                    <span>Penyusutan alat</span><span>{rupiah(liveHpp.toolDepreciation)}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2 text-muted-foreground">
                  <span>Pengali kompleksitas</span><span>×{liveHpp.complexityMultiplier.toFixed(1)}</span>
                </div>
                <div className="flex justify-between gap-2 text-muted-foreground">
                  <span>Buffer risiko ({Math.round(db.riskBufferPercentage * 100)}%)</span><span>{rupiah(liveHpp.riskBuffer)}</span>
                </div>
                <div className="flex justify-between gap-2 border-t pt-1.5 font-semibold">
                  <span>Total HPP</span><span>{rupiah(liveHpp.hpp)}</span>
                </div>
                {recPrice != null && (
                  <div className="border-t pt-1.5 space-y-1">
                    <div className="flex justify-between gap-2 text-muted-foreground">
                      <span>Harga jual disarankan (margin {Math.round(margin * 100)}%)</span>
                      <span className="font-medium text-foreground">{rupiah(recPrice)}</span>
                    </div>
                    {selectedProduct && (
                      <div className={`flex justify-between gap-2 ${selectedProduct.basePrice < recPrice ? "text-destructive" : "text-muted-foreground"}`}>
                        <span>Harga jual saat ini</span>
                        <span>{rupiah(selectedProduct.basePrice)}</span>
                      </div>
                    )}
                    {selectedProduct && selectedProduct.basePrice < recPrice && (
                      <p className="text-xs text-destructive">Harga jual di bawah rekomendasi untuk margin {Math.round(margin * 100)}%.</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>

          <label
            className={`flex items-center justify-between rounded-xl border bg-card p-4 ${completable ? "" : "opacity-60"}`}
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
            <button onClick={remove} className="w-full py-2 text-sm text-destructive">
              Hapus resep
            </button>
          )}

          <Dialog open={showAddIng} onOpenChange={setShowAddIng}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Bahan baru</DialogTitle>
                <DialogDescription>Tambah bahan tanpa keluar halaman.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Field label="Nama bahan">
                  <input value={newIngName} onChange={(e) => setNewIngName(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Satuan beli">
                  <select value={newIngUomId} onChange={(e) => setNewIngUomId(e.target.value)} className={inputCls}>
                    {db.uom.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.symbol})</option>
                    ))}
                  </select>
                </Field>
                <Field label="Harga">
                  <input type="number" value={newIngPrice} onChange={(e) => setNewIngPrice(e.target.value)} className={inputCls} />
                </Field>
              </div>
              <DialogFooter>
                <Button onClick={saveNewIngredient} disabled={savingIng}>{savingIng ? "Menyimpan..." : "Simpan"}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={showAddTool} onOpenChange={setShowAddTool}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Alat baru</DialogTitle>
                <DialogDescription>Tambah alat tanpa keluar halaman.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Field label="Nama alat">
                  <input value={newToolName} onChange={(e) => setNewToolName(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Biaya pembelian">
                  <input type="number" value={newToolCost} onChange={(e) => setNewToolCost(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Masa pakai (penggunaan)">
                  <input type="number" value={newToolLife} onChange={(e) => setNewToolLife(e.target.value)} className={inputCls} />
                </Field>
              </div>
              <DialogFooter>
                <Button onClick={saveNewTool} disabled={savingTool}>{savingTool ? "Menyimpan..." : "Simpan"}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </AppShell>
  );
}
