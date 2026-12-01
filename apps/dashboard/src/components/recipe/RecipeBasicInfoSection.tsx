import { Field, inputCls } from "@/components/app-shell";
import { SearchableSelect } from "@/components/ui/searchable-select";

interface RecipeBasicInfoSectionProps {
  products: Array<{ id: string; name: string }>;
  productId: string;
  onProductChange: (productId: string) => void;
  version: string;
  onVersionChange: (version: string) => void;
  minutes: string;
  onMinutesChange: (minutes: string) => void;
  difficulty: number;
  onDifficultyChange: (difficulty: number) => void;
  onProductSearch?: (q: string) => void;
  isSearchingProducts?: boolean;
}

export function RecipeBasicInfoSection({
  products,
  productId,
  onProductChange,
  version,
  onVersionChange,
  minutes,
  onMinutesChange,
  difficulty,
  onDifficultyChange,
  onProductSearch,
  isSearchingProducts,
}: RecipeBasicInfoSectionProps) {
  return (
    <>
      <Field label="Produk">
        <SearchableSelect
          value={productId}
          onChange={onProductChange}
          placeholder="Cari nama produk..."
          emptyText="Produk tidak ditemukan"
          options={products.map((p) => ({ value: p.id, label: p.name }))}
          onSearch={onProductSearch}
          isSearching={isSearchingProducts}
          disableClientFilter={Boolean(onProductSearch)}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Versi">
          <input
            value={version}
            onChange={(e) => onVersionChange(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field label="Waktu kerja (menit)">
          <input
            type="number"
            value={minutes}
            onChange={(e) => onMinutesChange(e.target.value)}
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
              onClick={() => onDifficultyChange(n)}
              className={`rounded-xl border py-2.5 text-sm font-semibold ${
                n <= difficulty ? "border-accent bg-accent text-accent-foreground" : "bg-card"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </Field>
    </>
  );
}
