import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Field, SectionTitle, inputCls } from "@/components/app-shell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { uid } from "@/lib/db/logic";
import { mutate, useDb } from "@/lib/db/store";

export type ToolLine = {
  key: string;
  toolId: string;
  quantity: number;
};

interface RecipeToolsSectionProps {
  tools: ToolLine[];
  onChange: (next: ToolLine[]) => void;
}

export function RecipeToolsSection({ tools, onChange }: RecipeToolsSectionProps) {
  const db = useDb();
  const [showAddTool, setShowAddTool] = useState(false);
  const [newToolName, setNewToolName] = useState("");
  const [newToolCost, setNewToolCost] = useState("");
  const [newToolLife, setNewToolLife] = useState("100");
  const [savingTool, setSavingTool] = useState(false);

  const updateLine = (key: string, patch: Partial<ToolLine>) => {
    onChange(tools.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const saveNewTool = async () => {
    const name = newToolName.trim();
    const cost = Number(newToolCost);
    const life = Number(newToolLife);
    if (!name) {
      toast.error("Nama alat wajib diisi");
      return;
    }
    if (!Number.isFinite(cost) || cost <= 0) {
      toast.error("Biaya pembelian harus lebih dari 0");
      return;
    }
    if (!Number.isFinite(life) || life <= 0 || !Number.isInteger(life)) {
      toast.error("Masa pakai harus bilangan bulat > 0");
      return;
    }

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
      onChange([...tools, { key: uid("t"), toolId: newId, quantity: 1 }]);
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

  return (
    <>
      <SectionTitle
        action={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowAddTool(true)}
              className="flex items-center gap-1 text-sm font-medium text-accent"
            >
              <Plus className="h-4 w-4" />
              Alat baru
            </button>
            <button
              type="button"
              onClick={() =>
                onChange([...tools, { key: uid("t"), toolId: db.tool[0]?.id ?? "", quantity: 1 }])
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
              onChange={(e) => updateLine(t.key, { toolId: e.target.value })}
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
              onChange={(e) => updateLine(t.key, { quantity: Number(e.target.value) })}
              className={`${inputCls} flex-1 text-center`}
            />
            <button
              type="button"
              onClick={() => onChange(tools.filter((x) => x.key !== t.key))}
              className="px-1"
            >
              <Trash2 className="h-4 w-4 text-muted-foreground" />
            </button>
          </div>
        ))}
      </div>

      <Dialog open={showAddTool} onOpenChange={setShowAddTool}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Alat baru</DialogTitle>
            <DialogDescription>Tambah alat tanpa keluar halaman.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Nama alat">
              <input
                value={newToolName}
                onChange={(e) => setNewToolName(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Biaya pembelian">
              <input
                type="number"
                value={newToolCost}
                onChange={(e) => setNewToolCost(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Masa pakai (penggunaan)">
              <input
                type="number"
                value={newToolLife}
                onChange={(e) => setNewToolLife(e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button onClick={saveNewTool} disabled={savingTool}>
              {savingTool ? "Menyimpan..." : "Simpan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}