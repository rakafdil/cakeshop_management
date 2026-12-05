import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { SectionTitle, inputCls } from "@/components/app-shell";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

interface RecipeStepsSectionProps {
  steps: string[];
  onChange: (next: string[]) => void;
}

export function RecipeStepsSection({ steps, onChange }: RecipeStepsSectionProps) {
  const [sectionOpen, setSectionOpen] = useState(true);

  const addStep = () => {
    setSectionOpen(true);
    onChange([...steps, ""]);
  };

  return (
    <Collapsible open={sectionOpen} onOpenChange={setSectionOpen}>
      <SectionTitle
        action={
          <button
            type="button"
            onClick={addStep}
            className="flex items-center gap-1 text-sm font-medium text-accent"
          >
            <Plus className="h-4 w-4" />
            Langkah
          </button>
        }
      >
        <span className="inline-flex items-center gap-2">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              title={sectionOpen ? "Sembunyikan bagian langkah" : "Tampilkan bagian langkah"}
              aria-label={sectionOpen ? "Sembunyikan bagian langkah" : "Tampilkan bagian langkah"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${sectionOpen ? "rotate-180" : ""}`}
              />
            </button>
          </CollapsibleTrigger>
          <span>Langkah</span>
        </span>
      </SectionTitle>

      <CollapsibleContent>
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
      </CollapsibleContent>
    </Collapsible>
  );
}
