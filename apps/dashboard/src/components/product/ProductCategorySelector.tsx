import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Chip, Field, inputCls } from "@/components/app-shell";
import { useProductCategories } from "@/hooks/use-products";

interface ProductCategorySelectorProps {
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}

export function ProductCategorySelector({ selectedIds, onChange }: ProductCategorySelectorProps) {
  const [showAddInput, setShowAddInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  const { categories, createCategory, isCreatingCategory } = useProductCategories();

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

    try {
      const created = await createCategory({ name: trimmedName });
      onChange([...selectedIds, created.id]);
      setNewCategoryName("");
      setShowAddInput(false);
      toast.success(`Kategori "${created.name}" ditambahkan`);
    } catch (err) {
      toast.error((err as Error).message || "Gagal menambahkan kategori");
    }
  };

  return (
    <Field label="Kategori">
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-2">
          {categories.map((category) => (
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
            <Plus
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                showAddInput ? "rotate-45" : "rotate-0"
              }`}
            />
            Tambah kategori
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
              disabled={isCreatingCategory}
            />
            <Button
              type="button"
              className="shrink-0 px-4"
              disabled={isCreatingCategory}
              onClick={() => void handleCreateCategory()}
            >
              {isCreatingCategory ? "..." : "Tambah"}
            </Button>
          </div>
        )}
      </div>
    </Field>
  );
}
