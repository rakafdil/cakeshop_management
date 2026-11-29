import type { InventoryItemType } from "./inventory-form.types";

type InventoryTypeSwitcherProps = {
  value: InventoryItemType;
  onChange: (type: InventoryItemType) => void;
};

const OPTIONS: { value: InventoryItemType; label: string; desc: string }[] = [
  { value: "ingredient", label: "Bahan Baku", desc: "Tepung, gula, kemasan, dll." },
  { value: "tool", label: "Peralatan", desc: "Mixer, loyang, oven, dll." },
];

export function InventoryTypeSwitcher({ value, onChange }: InventoryTypeSwitcherProps) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/40 p-1">
      {OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`rounded-lg px-3 py-2.5 text-left transition ${
              active
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span className="block text-sm font-semibold">{opt.label}</span>
            <span className="block text-[11px] opacity-80">{opt.desc}</span>
          </button>
        );
      })}
    </div>
  );
}
