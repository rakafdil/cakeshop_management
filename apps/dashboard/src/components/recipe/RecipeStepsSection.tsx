import { Plus, Trash2 } from "lucide-react";
import { SectionTitle, inputCls } from "@/components/app-shell";

interface RecipeStepsSectionProps {
  steps: string[];
  onChange: (next: string[]) => void;
}

export function RecipeStepsSection({ steps, onChange }: RecipeStepsSectionProps) {
  return (
    <>
      <SectionTitle
        action={
          <button
            type="button"
            onClick={() => onChange([...steps, ""])}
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
              onChange={(e) => onChange(steps.map((x, j) => (j === i ? e.target.value : x)))}
              className={`${inputCls} flex-1`}
              placeholder="Tulis langkah…"
            />
            <button
              type="button"
              onClick={() => onChange(steps.filter((_, j) => j !== i))}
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