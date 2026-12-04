import { asc, count, desc, eq, ilike, inArray } from 'drizzle-orm';
import { db } from '@bakery/database';
import {
  portfolio,
  product,
  productCategory,
  productCategoryMap,
  productValueProposition,
  recipe,
  valuePropositionTemplate,
} from '@bakery/database/schema';
import type { CreateProductDto, UpdateProductDto } from '@bakery/shared-schemas';
import { badRequest, notFound } from '../../lib/errors';
import { deleteProductImagesByUrls } from '../../lib/storage';

function normalizeBatchSize(
  productionType: 'batch' | 'unit' | undefined,
  batchSize: number | null | undefined,
): number | null | undefined {
  if (productionType === 'unit') return 1;
  if (productionType === 'batch') {
    if (batchSize == null || !Number.isInteger(batchSize) || batchSize < 1) {
      throw badRequest('Ukuran batch wajib diisi (integer >= 1) untuk produk batch');
    }
    return batchSize;
  }
  return batchSize;
}

export async function listProducts(params: {
  page: number;
  pageSize: number;
  q?: string;
}) {
  const { page, pageSize, q } = params;
  const where = q?.trim() ? ilike(product.name, `%${q.trim()}%`) : undefined;

  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(product)
      .where(where)
      .orderBy(desc(product.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(product).where(where),
  ]);

  const total = Number(totalRows[0]?.total ?? 0);
  return {
    data: rows,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getProductDetail(id: string) {
  const rows = await db.select().from(product).where(eq(product.id, id)).limit(1);
  const item = rows[0];
  if (!item) {
    throw notFound('Produk tidak ditemukan');
  }

  const [categoryRows, recipeRows, vpRows, portfolioRows] = await Promise.all([
    db
      .select({
        id: productCategory.id,
        name: productCategory.name,
        description: productCategory.description,
      })
      .from(productCategoryMap)
      .innerJoin(productCategory, eq(productCategoryMap.categoryId, productCategory.id))
      .where(eq(productCategoryMap.productId, id))
      .orderBy(asc(productCategory.name)),
    db
      .select()
      .from(recipe)
      .where(eq(recipe.productId, id))
      .orderBy(desc(recipe.createdAt)),
    db
      .select({
        id: valuePropositionTemplate.id,
        title: valuePropositionTemplate.title,
        content: valuePropositionTemplate.content,
        isActive: valuePropositionTemplate.isActive,
        createdAt: valuePropositionTemplate.createdAt,
      })
      .from(productValueProposition)
      .innerJoin(
        valuePropositionTemplate,
        eq(productValueProposition.templateId, valuePropositionTemplate.id),
      )
      .where(eq(productValueProposition.productId, id)),
    db
      .select()
      .from(portfolio)
      .where(eq(portfolio.productId, id))
      .orderBy(desc(portfolio.createdAt)),
  ]);

  return {
    ...item,
    category: categoryRows[0] ?? null,
    categories: categoryRows,
    recipes: recipeRows.map((r) => ({ ...r, ingredients: [], tools: [], images: [] })),
    valuePropositions: vpRows,
    portfolio: portfolioRows,
  };
}

function resolveCategoryIds(input: { categoryId?: string; categoryIds?: string[] }): string[] | undefined {
  if (input.categoryIds !== undefined) return [...new Set(input.categoryIds)];
  if (input.categoryId !== undefined) return [input.categoryId];
  return undefined;
}

export async function createProduct(input: CreateProductDto) {
  const categoryIds = resolveCategoryIds(input);
  const imageUrls =
    input.imageUrls ?? (input.imageUrl ? [input.imageUrl] : []);
  const imageUrl = input.imageUrl ?? imageUrls[0] ?? null;
  const batchSize = normalizeBatchSize(input.productionType, input.batchSize ?? null);

  const created = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(product)
      .values({
        name: input.name,
        description: input.description ?? null,
        imageUrl,
        imageUrls,
        productionType: input.productionType,
        batchSize: batchSize ?? (input.productionType === 'unit' ? 1 : null),
        fulfillmentType: input.fulfillmentType ?? 'hybrid',
        marketSegment: input.marketSegment,
        basePrice: input.basePrice,
        isActive: input.isActive ?? true,
      })
      .returning();

    if (!inserted) {
      throw new Error('Gagal membuat produk');
    }

    if (categoryIds && categoryIds.length > 0) {
      const validCategories = await tx
        .select({ id: productCategory.id })
        .from(productCategory)
        .where(inArray(productCategory.id, categoryIds));

      if (validCategories.length > 0) {
        await tx.insert(productCategoryMap).values(
          validCategories.map((c) => ({
            productId: inserted.id,
            categoryId: c.id,
          })),
        );
      }
    }

    return inserted;
  });

  return getProductDetail(created.id);
}

export async function updateProduct(id: string, input: UpdateProductDto) {
  const existing = await db
    .select({ id: product.id, productionType: product.productionType, batchSize: product.batchSize })
    .from(product)
    .where(eq(product.id, id))
    .limit(1);
  if (!existing[0]) {
    throw notFound('Produk tidak ditemukan');
  }

  const categoryIds = resolveCategoryIds(input);
  const nextProductionType = input.productionType ?? existing[0].productionType;
  const nextBatchSizeRaw =
    input.batchSize !== undefined ? input.batchSize : existing[0].batchSize;
  const normalizedBatchSize = normalizeBatchSize(nextProductionType, nextBatchSizeRaw ?? null);

  await db.transaction(async (tx) => {
    const updates: Partial<typeof product.$inferInsert> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.description !== undefined) updates.description = input.description;
    if (input.imageUrls !== undefined) {
      updates.imageUrls = input.imageUrls;
      updates.imageUrl = input.imageUrl !== undefined ? input.imageUrl : (input.imageUrls[0] ?? null);
    } else if (input.imageUrl !== undefined) {
      updates.imageUrl = input.imageUrl;
      updates.imageUrls = input.imageUrl ? [input.imageUrl] : [];
    }
    if (input.productionType !== undefined) updates.productionType = input.productionType;
    if (input.productionType !== undefined || input.batchSize !== undefined) {
      updates.batchSize = normalizedBatchSize ?? (nextProductionType === 'unit' ? 1 : null);
    }
    if (input.fulfillmentType !== undefined) updates.fulfillmentType = input.fulfillmentType;
    if (input.marketSegment !== undefined) updates.marketSegment = input.marketSegment;
    if (input.basePrice !== undefined) updates.basePrice = input.basePrice;
    if (input.isActive !== undefined) updates.isActive = input.isActive;

    if (Object.keys(updates).length > 0) {
      await tx.update(product).set(updates).where(eq(product.id, id));
    }

    if (categoryIds !== undefined) {
      await tx.delete(productCategoryMap).where(eq(productCategoryMap.productId, id));
      if (categoryIds.length > 0) {
        const validCategories = await tx
          .select({ id: productCategory.id })
          .from(productCategory)
          .where(inArray(productCategory.id, categoryIds));

        if (validCategories.length > 0) {
          await tx.insert(productCategoryMap).values(
            validCategories.map((c) => ({
              productId: id,
              categoryId: c.id,
            })),
          );
        }
      }
    }
  });

  return getProductDetail(id);
}

export async function deleteProduct(id: string) {
  const existing = await db
    .select({ id: product.id, imageUrl: product.imageUrl, imageUrls: product.imageUrls })
    .from(product)
    .where(eq(product.id, id))
    .limit(1);

  const row = existing[0];
  if (!row) {
    throw notFound('Produk tidak ditemukan');
  }

  await db.delete(product).where(eq(product.id, id));

  const urls = [row.imageUrl, ...(row.imageUrls ?? [])].filter(
    (u): u is string => typeof u === 'string' && u.length > 0,
  );
  await deleteProductImagesByUrls(urls);
}
