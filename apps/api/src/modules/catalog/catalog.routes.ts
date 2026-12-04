import { Hono } from "hono";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@bakery/database";
import {
  CreateIngredientPriceHistoryInputSchema,
  CreateIngredientSchema,
  CreateLaborRateSchema,
  CreateProductCategorySchema,
  CreateProductSchema,
  CreateRecipeImageInputSchema,
  CreateRecipeIngredientInputSchema,
  CreateRecipeSchema,
  CreateRecipeToolInputSchema,
  CreateToolSchema,
  CreateUomConversionSchema,
  CreateUomSchema,
  idParamSchema,
  IngredientPriceHistoryQuerySchema,
  IngredientResponseSchema,
  LaborRateResponseSchema,
  ProductCategoryResponseSchema,
  ProductListQuerySchema,
  RecipeResponseSchema,
  SetProductCategoriesInputSchema,
  ToolResponseSchema,
  UomConversionListResponseSchema,
  UomConversionResponseSchema,
  UomResponseSchema,
  UpdateIngredientSchema,
  UpdateLaborRateSchema,
  UpdateProductCategorySchema,
  UpdateProductSchema,
  UpdateRecipeSchema,
  UpdateToolSchema,
  UpdateUomConversionSchema,
  UpdateUomSchema,
} from "@bakery/shared-schemas";
import type { CreateProductDto, CreateRecipeDto, UpdateProductDto, UpdateRecipeDto } from "@bakery/shared-schemas";
import { autoCrud } from "../../lib/crud";
import { badRequest, notFound, unimplemented } from "../../lib/errors";
import { getProductImage, uploadProductImage } from "../../lib/storage";
import {
  createProduct,
  deleteProduct,
  getProductDetail,
  listProducts,
  updateProduct,
} from "./product.service";
import {
  createRecipe,
  deleteRecipe,
  getRecipeDetail,
  listRecipes,
  updateRecipe,
} from "./recipe.service";
import { zValid } from "../../lib/validators";
import { authenticate, type AppEnv } from "../../middleware/auth";
import {
  ingredient,
  ingredientPriceHistory,
  laborRate,
  productCategory,
  recipe,
  tool,
  uom,
  uomConversion,
} from "@bakery/database/schema";

// Katalog: produk, kategori, resep, bahan baku (ingredient), satuan (UOM), alat, tarif tenaga kerja.
// Seluruh endpoint authenticated — belum ada bisnis logic (stub 501).

// Produk BUKAN resource CRUD reusable (tidak ada di tabel api-mapping.md
// bagian 3), jadi tidak memakai autoCrud. Kontraknya ada di bagian 5.1:
// - POST/PATCH: `categoryId` bukan kolom `product`; create menyimpan row
//   `product` lalu `product_category_map`, update mengganti category map
//   hanya bila diminta.
// - GET /:id, POST (201), PATCH: response `{ data: ProductDetail }` (JOIN).
// - GET list: `{ data: ProductSummary[], pagination }`.
// - DELETE: 204, relasi ikut terhapus sesuai FK.
export const productsRoutes = new Hono<AppEnv>();

// Serve gambar produk dari object storage (public read untuk tag <img>)
productsRoutes.get("/images/*", async (c) => {
  const prefix = "/api/products/images/";
  const key = c.req.path.startsWith(prefix) ? c.req.path.slice(prefix.length) : "";
  if (!key) throw notFound("Gambar tidak ditemukan");
  const { body, contentType } = await getProductImage(key);
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
});

productsRoutes.use("*", authenticate);

productsRoutes.post("/upload-image", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw badRequest("Field 'file' wajib diisi");
  }
  const uploaded = await uploadProductImage(file);
  return c.json({ data: uploaded }, 201);
});

productsRoutes.get("/", zValid("query", ProductListQuerySchema), async (c) => {
  const query = c.req.valid("query" as never) as { page: number; pageSize: number; q?: string };
  const result = await listProducts(query);
  return c.json(result);
});

productsRoutes.get("/:id", zValid("param", idParamSchema), async (c) => {
  const { id } = c.req.valid("param" as never) as { id: string };
  const data = await getProductDetail(id);
  return c.json({ data });
});

productsRoutes.post("/", zValid("json", CreateProductSchema), async (c) => {
  const body = c.req.valid("json" as never) as CreateProductDto;
  const data = await createProduct(body);
  return c.json({ data }, 201);
});

productsRoutes.patch(
  "/:id",
  zValid("param", idParamSchema),
  zValid("json", UpdateProductSchema),
  async (c) => {
    const { id } = c.req.valid("param" as never) as { id: string };
    const body = c.req.valid("json" as never) as UpdateProductDto;
    const data = await updateProduct(id, body);
    return c.json({ data });
  },
);

productsRoutes.delete("/:id", zValid("param", idParamSchema), async (c) => {
  const { id } = c.req.valid("param" as never) as { id: string };
  await deleteProduct(id);
  return c.body(null, 204);
});

export const categoriesRoutes = autoCrud({
  label: "product-categories",
  table: productCategory,
  createSchema: CreateProductCategorySchema,
  updateSchema: UpdateProductCategorySchema,
  responseSchema: ProductCategoryResponseSchema,
  idColumn: productCategory.id,
  middleware: [authenticate],
  searchColumns: [productCategory.name],
});

export const recipesRoutes = new Hono<AppEnv>();
recipesRoutes.use("*", authenticate);

recipesRoutes.get("/", async (c) => {
  const page = Math.max(1, Number(c.req.query("page") ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(c.req.query("pageSize") ?? 20)));
  const productId = c.req.query("productId")?.trim();
  const q = c.req.query("q")?.trim();
  const result = await listRecipes({
    page,
    pageSize,
    ...(productId ? { productId } : {}),
    ...(q ? { q } : {}),
  });
  return c.json(result);
});

recipesRoutes.get("/:id", zValid("param", idParamSchema), async (c) => {
  const { id } = c.req.valid("param" as never) as { id: string };
  const data = await getRecipeDetail(id);
  return c.json({ data });
});

recipesRoutes.post("/", zValid("json", CreateRecipeSchema), async (c) => {
  const body = c.req.valid("json" as never) as CreateRecipeDto;
  const data = await createRecipe(body);
  return c.json({ data }, 201);
});

recipesRoutes.patch(
  "/:id",
  zValid("param", idParamSchema),
  zValid("json", UpdateRecipeSchema),
  async (c) => {
    const { id } = c.req.valid("param" as never) as { id: string };
    const body = c.req.valid("json" as never) as UpdateRecipeDto;
    const data = await updateRecipe(id, body);
    return c.json({ data });
  },
);

recipesRoutes.delete("/:id", zValid("param", idParamSchema), async (c) => {
  const { id } = c.req.valid("param" as never) as { id: string };
  await deleteRecipe(id);
  return c.body(null, 204);
});

export const ingredientsRoutes = autoCrud({
  label: "ingredients",
  table: ingredient,
  createSchema: CreateIngredientSchema,
  updateSchema: UpdateIngredientSchema,
  responseSchema: IngredientResponseSchema,
  idColumn: ingredient.id,
  middleware: [authenticate],
  searchColumns: [ingredient.name],
});

export const uomRoutes = autoCrud({
  label: "uoms",
  table: uom,
  idColumn: uom.id,
  createSchema: CreateUomSchema,
  updateSchema: UpdateUomSchema,
  responseSchema: UomResponseSchema,
  middleware: [authenticate],
  searchColumns: [uom.name, uom.symbol],
});

export const uomConversionRoutes = new Hono<AppEnv>();
uomConversionRoutes.use("*", authenticate);

uomConversionRoutes.get("/", async (c) => {
  const page = Math.max(1, Number(c.req.query("page") ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(c.req.query("pageSize") ?? 20)));
  const ingredientId = c.req.query("ingredientId")?.trim();
  const fromUomId = c.req.query("fromUomId")?.trim();
  const toUomId = c.req.query("toUomId")?.trim();

  const conditions = [];
  if (ingredientId) conditions.push(eq(uomConversion.ingredientId, ingredientId));
  if (fromUomId) conditions.push(eq(uomConversion.fromUomId, fromUomId));
  if (toUomId) conditions.push(eq(uomConversion.toUomId, toUomId));
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const offset = (page - 1) * pageSize;
  const base = db.select().from(uomConversion);
  const countBase = db.select({ count: sql<number>`count(*)` }).from(uomConversion);
  const [rows, [{ count }]] = await Promise.all([
    (where ? base.where(where) : base).limit(pageSize).offset(offset),
    (where ? countBase.where(where) : countBase),
  ]);

  return c.json({
    data: rows,
    pagination: { page, limit: pageSize, total: Number(count) },
  });
});

uomConversionRoutes.post("/", zValid("json", CreateUomConversionSchema), async (c) => {
  const body = await c.req.json();
  const [created] = await db
    .insert(uomConversion)
    .values(body as any)
    .returning();
  return c.json({ data: created }, 201);
});

uomConversionRoutes.patch("/:id", zValid("param", idParamSchema), zValid("json", UpdateUomConversionSchema), async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const [updated] = await db
    .update(uomConversion)
    .set(body as any)
    .where(eq(uomConversion.id, id))
    .returning();
  if (!updated) throw notFound("uom-conversions not found");
  return c.json({ data: updated });
});

uomConversionRoutes.delete("/:id", zValid("param", idParamSchema), async (c) => {
  const id = c.req.param("id");
  const [deleted] = await db
    .delete(uomConversion)
    .where(eq(uomConversion.id, id))
    .returning({ id: uomConversion.id });
  if (!deleted) throw notFound("uom-conversions not found");
  return c.body(null, 204);
});

export const toolRoutes = autoCrud({
  label: "tools",
  table: tool,
  createSchema: CreateToolSchema,
  updateSchema: UpdateToolSchema,
  responseSchema: ToolResponseSchema,
  idColumn: tool.id,
  middleware: [authenticate],
  searchColumns: [tool.name],
});

export const laborRateRoutes = autoCrud({
  label: "labor-rates",
  table: laborRate,
  createSchema: CreateLaborRateSchema,
  updateSchema: UpdateLaborRateSchema,
  responseSchema: LaborRateResponseSchema,
  idColumn: laborRate.id,
  middleware: [authenticate],
});

// --- relasi & sub-resource ---

// pasang kategori ke sebuah produk (replace product_category_map, transactional)
export const productCategoriesRoutes = new Hono<AppEnv>();
productCategoriesRoutes.use("*", authenticate);
productCategoriesRoutes.put(
  "/:id/categories",
  zValid("param", idParamSchema),
  zValid("json", SetProductCategoriesInputSchema),
  (c) => unimplemented("set product categories belum diimplementasikan"),
);

// riwayat harga per bahan baku
export const ingredientPriceHistoryRoutes = new Hono<AppEnv>();
ingredientPriceHistoryRoutes.use("*", authenticate);
ingredientPriceHistoryRoutes.get(
  "/:id/price-history",
  zValid("param", idParamSchema),
  zValid("query", IngredientPriceHistoryQuerySchema),
  async (c) => {
    const id = c.req.param("id");
    const page = Number(c.req.query("page") ?? 1);
    const pageSize = Number(c.req.query("pageSize") ?? 20);
    const rows = await db
      .select()
      .from(ingredientPriceHistory)
      .where(eq(ingredientPriceHistory.ingredientId, id))
      .orderBy(desc(ingredientPriceHistory.changedAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    return c.json({
      data: rows,
      pagination: { page, limit: pageSize, total: rows.length },
    });
  },
);
ingredientPriceHistoryRoutes.post(
  "/:id/price-history",
  zValid("param", idParamSchema),
  zValid("json", CreateIngredientPriceHistoryInputSchema),
  async (c) => {
    const id = c.req.param("id");
    const { price, purchaseQty } = await c.req.json<{ price: string; purchaseQty?: string }>();
    const qty = purchaseQty ?? "1";
    const [previous] = await db
      .select({ price: ingredientPriceHistory.price })
      .from(ingredientPriceHistory)
      .where(eq(ingredientPriceHistory.ingredientId, id))
      .orderBy(desc(ingredientPriceHistory.changedAt))
      .limit(1);
    const [created] = await db
      .insert(ingredientPriceHistory)
      .values({ ingredientId: id, price, purchaseQty: qty, previousPrice: previous?.price ?? null })
      .returning();

    // Sync harga patokan bahan agar form/HPP bisa menampilkan & memakai harga terbaru.
    await db
      .update(ingredient)
      .set({ standardReferencePrice: price, standardPurchaseQty: qty, updatedAt: new Date() })
      .where(eq(ingredient.id, id));

    return c.json({ data: created }, 201);
  },
);

// child relation resep: bahan, alat, gambar (belum ada route di app.ts)
export const recipeChildrenRoutes = new Hono<AppEnv>();
recipeChildrenRoutes.use("*", authenticate);

recipeChildrenRoutes.get(
  "/:id/ingredients",
  zValid("param", idParamSchema),
  (c) => unimplemented("list recipe ingredients belum diimplementasikan"),
);
recipeChildrenRoutes.post(
  "/:id/ingredients",
  zValid("param", idParamSchema),
  zValid("json", CreateRecipeIngredientInputSchema),
  (c) => unimplemented("add recipe ingredient belum diimplementasikan"),
);

recipeChildrenRoutes.get("/:id/tools", zValid("param", idParamSchema), (c) =>
  unimplemented("list recipe tools belum diimplementasikan"),
);
recipeChildrenRoutes.post(
  "/:id/tools",
  zValid("param", idParamSchema),
  zValid("json", CreateRecipeToolInputSchema),
  (c) => unimplemented("add recipe tool belum diimplementasikan"),
);

recipeChildrenRoutes.get("/:id/images", zValid("param", idParamSchema), (c) =>
  unimplemented("list recipe images belum diimplementasikan"),
);
recipeChildrenRoutes.post(
  "/:id/images",
  zValid("param", idParamSchema),
  zValid("json", CreateRecipeImageInputSchema),
  (c) => unimplemented("add recipe image belum diimplementasikan"),
);
