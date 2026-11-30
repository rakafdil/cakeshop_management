import { Plus, Search, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Field, inputCls } from "@/components/app-shell";
import { useProductCategories } from "@/hooks/use-products";

interface ProductCategorySelectorProps {
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}

export function ProductCategorySelector({ selectedIds, onChange }: ProductCategorySelectorProps) {
  const [query, setQuery] = useState("");
  const [isFocused, setIsFocused] = useState(false);

  const { categories, createCategory, isCreatingCategory, deleteCategory, isDeletingCategory } =
    useProductCategories();

  const selectedCategories = useMemo(
    () => selectedIds.map((id) => categories.find((c) => c.id === id)).filter(Boolean) as typeof categories,
    [categories, selectedIds],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!normalizedQuery) return [];
    return categories.filter((c) => c.name.toLowerCase().includes(normalizedQuery));
  }, [categories, normalizedQuery]);

  const exactMatch = useMemo(
    () => categories.find((c) => c.name.toLowerCase() === normalizedQuery),
    [categories, normalizedQuery],
  );

  const showDropdown = isFocused && normalizedQuery.length > 0;

  const addCategory = (id: string) => {
    if (selectedIds.includes(id)) return;
    onChange([...selectedIds, id]);
    setQuery("");
  };

  const removeCategory = (id: string) => {
    onChange(selectedIds.filter((x) => x !== id));
  };

  const handleCreate = async () => {
    const name = query.trim();
    if (!name) return;
    try {
      const created = await createCategory({ name });
      onChange([...selectedIds, created.id]);
      setQuery("");
      toast.success(`Kategori "${created.name}" ditambahkan`);
    } catch (err) {
      toast.error((err as Error).message || "Gagal menambahkan kategori");
    }
  };

  const handleDelete = async (id: string, name: string) => {
    const ok = window.confirm(`Hapus kategori "${name}"? Kategori akan dihapus permanen.`);
    if (!ok) return;
    try {
      await deleteCategory(id);
      onChange(selectedIds.filter((x) => x !== id));
      toast.success(`Kategori "${name}" dihapus`);
    } catch (err) {
      toast.error((err as Error).message || "Gagal menghapus kategori");
    }
  };

  return (
    <Field label="Kategori" hint="Cari kategori, pilih yang sudah ada, atau buat baru.">
      <div className="space-y-2.5">
        {selectedCategories.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {selectedCategories.map((category) => (
              <span
                key={category.id}
                className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary"
              >
                {category.name}
                <button
                  type="button"
                  onClick={() => removeCategory(category.id)}
                  className="rounded-full p-0.5 hover:bg-primary/15"
                  aria-label={`Hapus ${category.name} dari pilihan`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Belum ada kategori dipilih.</p>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setTimeout(() => setIsFocused(false), 120)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (exactMatch) addCategory(exactMatch.id);
                else if (normalizedQuery) void handleCreate();
              }
              if (e.key === "Escape") setQuery("");
            }}
            placeholder="Cari kategori..."
            className={`${inputCls} pl-9`}
            disabled={isCreatingCategory || isDeletingCategory}
          />

          {showDropdown && (
            <div className="absolute z-20 mt-1 w-full rounded-xl border bg-popover p-1 shadow-md">
              {matches.length > 0 ? (
                <div className="max-h-56 overflow-auto">
                  {matches.map((category) => {
                    const selected = selectedIds.includes(category.id);
                    return (
                      <div
                        key={category.id}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/60"
                      >
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => addCategory(category.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                          disabled={selected}
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate">
                            {selected ? category.name : `Kategori yang sudah ada: ${category.name}`}
                          </span>
                          {selected && (
                            <span className="ml-auto shrink-0 text-xs text-muted-foreground">Dipilih</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void handleDelete(category.id, category.name)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Hapus kategori ${category.name}`}
                          title="Hapus kategori"
                          disabled={isDeletingCategory}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleCreate()}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted/60"
                  disabled={isCreatingCategory}
                >
                  <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>
                    {isCreatingCategory ? "Membuat..." : `+ Kategori Baru: "${query.trim()}"`}
                  </span>
                </button>
              )}

              {matches.length > 0 && !exactMatch && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleCreate()}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg border-t px-3 py-2 text-left text-sm hover:bg-muted/60"
                  disabled={isCreatingCategory}
                >
                  <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>{isCreatingCategory ? "Membuat..." : `+ Kategori Baru: "${query.trim()}"`}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Field>
  );
}
