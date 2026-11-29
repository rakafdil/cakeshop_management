import { Link } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";
import { SectionTitle, inputCls } from "@/components/app-shell";
import { useTools } from "@/hooks/use-tools";
import { uid } from "@/lib/db/logic";

export type ToolLine = {
  key: string;
  toolId: string;
  quantity: number;
};

interface RecipeToolsSectionProps {
  tools: ToolLine[];
  onChange: (next: ToolLine[]) => void;
  returnTo?: string;
}

export function RecipeToolsSection({ tools, onChange, returnTo }: RecipeToolsSectionProps) {
  const toolsQuery = useTools({ pageSize: 100 });
  const apiTools = toolsQuery.data?.data ?? [];

  useEffect(() => {
    if (toolsQuery.error) {
      toast.error(toolsQuery.error instanceof Error ? toolsQuery.error.message : "Gagal memuat alat");
    }
  }, [toolsQuery.error]);

  const updateLine = (key: string, patch: Partial<ToolLine>) => {
    onChange(tools.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  return (
    <>
      <SectionTitle
        action={
          <div className="flex items-center gap-3">
            <Link
              to="/inventory/form"
              search={{ type: "tool", ...(returnTo ? { returnTo } : {}) }}
              className="flex items-center gap-1 text-sm font-medium text-accent"
            >
              <Plus className="h-4 w-4" />
              Alat baru
            </Link>
            <button
              type="button"
              onClick={() =>
                onChange([...tools, { key: uid("t"), toolId: apiTools[0]?.id ?? "", quantity: 1 }])
              }
              disabled={toolsQuery.isLoading}
              className="flex items-center gap-1 text-sm font-medium text-accent disabled:opacity-50"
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
        {tools.length === 0 && <p className="text-sm text-muted-foreground">Belum ada alat.</p>}
        {tools.map((t) => (
          <div key={t.key} className="flex gap-2">
            <select
              value={t.toolId}
              onChange={(e) => updateLine(t.key, { toolId: e.target.value })}
              className={`${inputCls} flex-3`}
            >
              <option value="" disabled>
                {toolsQuery.isLoading ? "Memuat alat..." : "Pilih alat..."}
              </option>
              {apiTools.map((x) => (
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
    </>
  );
}