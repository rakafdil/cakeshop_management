import { Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { inputCls } from "@/components/app-shell";
import { useProductCategories } from "@/hooks/use-products";
import { productCategoriesApi } from "@/lib/endpoints/products";
import type { ProductCategoryDto as ProductCategory } from "@bakery/shared-schemas";

interface ProductCategorySelectorProps {
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}

export function ProductCategorySelector({ selectedIds, onChange }: ProductCategorySelectorProps) {
  const searchInputId = useId();
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [known, setKnown] = useState<Record<string, ProductCategory>>({});

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const {
    categories,
    isLoading,
    createCategory,
    isCreatingCategory,
    deleteCategory,
    isDeletingCategory,
  } = useProductCategories({
    ...(debouncedQ ? { q: debouncedQ } : {}),
    pageSize: 5,
    enabled: isFocused,
  });

  useEffect(() => {
    if (categories.length === 0) return;
    setKnown((prev) => {
      const next = { ...prev };
      for (const c of categories) next[c.id] = c;
      return next;
    });
  }, [categories]);

  useEffect(() => {
    const missing = selectedIds.filter((id) => !known[id]);
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(missing.map((id) => productCategoriesApi.get(id).catch(() => null))).then(
      (rows) => {
        if (cancelled) return;
        setKnown((prev) => {
          const next = { ...prev };
          for (const row of rows) if (row) next[row.id] = row;
          return next;
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [selectedIds, known]);

  const selectedCategories = useMemo(
    () => selectedIds.map((id) => known[id]).filter(Boolean) as ProductCategory[],
    [known, selectedIds],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const exactMatch = useMemo(
    () => categories.find((c) => c.name.toLowerCase() === normalizedQuery),
    [categories, normalizedQuery],
  );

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
      setKnown((prev) => ({ ...prev, [created.id]: created }));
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
      setKnown((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      onChange(selectedIds.filter((x) => x !== id));
      toast.success(`Kategori "${name}" dihapus`);
    } catch (err) {
      toast.error((err as Error).message || "Gagal menghapus kategori");
    }
  };

  return (
    <div className="block">
      <label htmlFor={searchInputId} className="mb-1.5 block text-sm font-medium">
        Kategori
      </label>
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
            id={searchInputId}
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

          {isFocused && (
            <div className="absolute z-20 mt-1 w-full rounded-xl border bg-popover p-1 shadow-md">
              {isLoading ? (
                <p className="px-3 py-2 text-sm text-muted-foreground">Mencari...</p>
              ) : categories.length > 0 ? (
                <div className="max-h-56 overflow-auto">
                  {!normalizedQuery && (
                    <p className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Top 5 kategori
                    </p>
                  )}
                  {categories.map((category) => {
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
                            <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                              Dipilih
                            </span>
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
              ) : normalizedQuery ? (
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
              ) : (
                <p className="px-3 py-2 text-sm text-muted-foreground">Belum ada kategori.</p>
              )}

              {normalizedQuery && categories.length > 0 && !exactMatch && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleCreate()}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg border-t px-3 py-2 text-left text-sm hover:bg-muted/60"
                  disabled={isCreatingCategory}
                >
                  <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>
                    {isCreatingCategory ? "Membuat..." : `+ Kategori Baru: "${query.trim()}"`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <p className="mt-1 block text-xs text-muted-foreground">
        Cari kategori, pilih yang sudah ada, atau buat baru.
      </p>
    </div>
  );
}
