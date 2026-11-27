import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Chip, Field, inputCls } from "@/components/app-shell";
import { mutate, useDb } from "@/lib/db/store";
import { productCategoriesApi } from "@/lib/endpoints/products";

interface ProductCategorySelectorProps {
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}

export function ProductCategorySelector({ selectedIds, onChange }: ProductCategorySelectorProps) {
  const db = useDb();
  const [showAddInput, setShowAddInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    productCategoriesApi
      .list()
      .then((categories) => {
        if (isCancelled || categories.length === 0) return;
        mutate((draft) => {
          for (const category of categories) {
            if (!draft.productCategory.some((existing) => existing.id === category.id)) {
              draft.productCategory.push({
                id: category.id,
                name: category.name,
                description: category.description ?? null,
              });
            }
          }
        });
      })
      .catch(() => {
        // Gunakan data lokal jika API belum siap
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  const toggleCategory = (categoryId: string) => {
    const nextIds = selectedIds.includes(categoryId)
      ? selectedIds.filter((id) => id !== categoryId)
      : [...selectedIds, categoryId];
    onChange(nextIds);
  };

  const handleCreateCategory = async () => {
    const trimmedName = newCategoryName.trim();
    if (!trimmedName) {
      toast.error("Nama kategori wajib diisi");
      return;
    }

    const existing = db.productCategory.find(
      (cat) => cat.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (existing) {
      if (!selectedIds.includes(existing.id)) {
        onChange([...selectedIds, existing.id]);
      }
      setNewCategoryName("");
      setShowAddInput(false);
      toast.info(`Kategori "${existing.name}" dipilih`);
      return;
    }

    setIsCreating(true);
    try {
      const created = await productCategoriesApi.create({ name: trimmedName });
      mutate((draft) => {
        if (!draft.productCategory.some((cat) => cat.id === created.id)) {
          draft.productCategory.push({
            id: created.id,
            name: created.name,
            description: created.description ?? null,
          });
        }
      });
      onChange([...selectedIds, created.id]);
      setNewCategoryName("");
      setShowAddInput(false);
      toast.success(`Kategori "${created.name}" ditambahkan`);
    } catch (err) {
      toast.error((err as Error).message || "Gagal menambahkan kategori");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Field label="Kategori">
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-2">
          {db.productCategory.map((category) => (
            <Chip
              key={category.id}
              active={selectedIds.includes(category.id)}
              onClick={() => toggleCategory(category.id)}
            >
              {category.name}
            </Chip>
          ))}
          <button
            type="button"
            onClick={() => setShowAddInput((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed px-3.5 py-2 text-xs font-medium text-muted-foreground transition hover:border-primary hover:text-foreground"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah kategori
          </button>
        </div>

        {showAddInput && (
          <div className="flex gap-2">
            <input
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCreateCategory();
                }
              }}
              placeholder="Nama kategori baru (mis. Hampers)"
              className={inputCls}
              disabled={isCreating}
            />
            <Button
              type="button"
              className="shrink-0 px-4"
              disabled={isCreating}
              onClick={() => void handleCreateCategory()}
            >
              {isCreating ? "..." : "Tambah"}
            </Button>
          </div>
        )}
      </div>
    </Field>
  );
}
