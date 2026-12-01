import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductCategorySelector } from "./ProductCategorySelector";

const { useProductCategoriesMock, getCategoryMock } = vi.hoisted(() => ({
  useProductCategoriesMock: vi.fn(),
  getCategoryMock: vi.fn(),
}));

vi.mock("@/hooks/use-products", () => ({
  useProductCategories: useProductCategoriesMock,
}));

vi.mock("@/lib/endpoints/products", () => ({
  productCategoriesApi: { get: getCategoryMock },
}));

describe("ProductCategorySelector", () => {
  beforeEach(() => {
    useProductCategoriesMock.mockReturnValue({
      categories: [],
      isLoading: false,
      createCategory: vi.fn(),
      isCreatingCategory: false,
      deleteCategory: vi.fn(),
      isDeletingCategory: false,
    });
    getCategoryMock.mockResolvedValue({ id: "category-1", name: "Pastry" });
  });

  it("only removes a selected category when its remove button is clicked", async () => {
    const onChange = vi.fn();
    render(<ProductCategorySelector selectedIds={["category-1"]} onChange={onChange} />);

    fireEvent.click(await screen.findByText("Pastry"));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Hapus Pastry dari pilihan" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
