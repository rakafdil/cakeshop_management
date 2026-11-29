export type InventoryItemType = "ingredient" | "tool";

export type InventoryFormStatus = {
  loading: boolean;
  saving: boolean;
};

export type InventoryFormProps = {
  id?: string | undefined;
  formId: string;
  returnTo?: string | undefined;
  onStatusChange: (status: InventoryFormStatus) => void;
};

export const formatThousands = (digits: string) => {
  if (!digits) return "";
  const num = Number(digits);
  return Number.isFinite(num) ? num.toLocaleString("id-ID") : "";
};

export const sanitizeDigits = (value: string) => value.replace(/\D/g, "");