import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, Button, meta } from "@/components/app-shell";
import { IngredientForm } from "@/components/inventory/IngredientForm";
import type {
  InventoryFormStatus,
  InventoryItemType,
} from "@/components/inventory/inventory-form.types";
import { InventoryTypeSwitcher } from "@/components/inventory/InventoryTypeSwitcher";
import { ToolForm } from "@/components/inventory/ToolForm";
import { useIngredient } from "@/hooks/use-ingredients";
import { useTool } from "@/hooks/use-tools";

const FORM_ID = "inventory-entity-form";

export const Route = createFileRoute("/inventory/form")({
  validateSearch: (s: Record<string, unknown>): { id?: string; type?: InventoryItemType } => ({
    ...(typeof s["id"] === "string" ? { id: s["id"] } : {}),
    ...(s["type"] === "tool" || s["type"] === "ingredient" ? { type: s["type"] } : {}),
  }),
  head: () => meta("Form Inventori — Cakeshop Manager", "Tambah atau ubah bahan baku & peralatan."),
  component: InventoryFormPage,
});

function InventoryFormPage() {
  const { id, type } = Route.useSearch();
  const nav = Route.useNavigate();

  const shouldDetect = Boolean(id) && !type;
  const ingredientQuery = useIngredient(shouldDetect ? id : undefined);
  const ingredientNotFound =
    ingredientQuery.isError ||
    (ingredientQuery.error as { response?: { status?: number } } | null)?.response?.status === 404;
  const toolQuery = useTool(shouldDetect && ingredientNotFound ? id : undefined);

  const detectedType: InventoryItemType | null = !shouldDetect
    ? null
    : ingredientQuery.data
      ? "ingredient"
      : toolQuery.data
        ? "tool"
        : null;

  const detectionFailed = shouldDetect && ingredientQuery.isError && toolQuery.isError;
  const detecting = shouldDetect && !detectedType && !detectionFailed;

  const activeType: InventoryItemType = type ?? detectedType ?? "ingredient";
  const [status, setStatus] = useState<InventoryFormStatus>({
    loading: false,
    saving: false,
  });

  const handleTypeChange = (nextType: InventoryItemType) => {
    if (nextType === activeType) return;
    nav({
      search: (prev) => ({ ...prev, type: nextType }),
      replace: true,
    });
  };

  const title = id
    ? activeType === "tool"
      ? "Edit peralatan"
      : "Edit bahan baku"
    : "Inventori baru";

  if (detecting) {
    return (
      <AppShell back adminOnly title="Memuat inventori...">
        {() => null}
      </AppShell>
    );
  }

  return (
    <AppShell
      back
      adminOnly
      title={title}
      bottomBar={
        <Button
          type="submit"
          form={FORM_ID}
          className="w-full py-4"
          disabled={status.saving || status.loading}
        >
          {status.saving ? "Menyimpan..." : "Simpan"}
        </Button>
      }
    >
      {() => (
        <div className="space-y-4 pb-6">
          {!id && <InventoryTypeSwitcher value={activeType} onChange={handleTypeChange} />}

          {activeType === "tool" ? (
            <ToolForm id={id} formId={FORM_ID} onStatusChange={setStatus} />
          ) : (
            <IngredientForm id={id} formId={FORM_ID} onStatusChange={setStatus} />
          )}
        </div>
      )}
    </AppShell>
  );
}
