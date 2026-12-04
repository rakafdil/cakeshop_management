import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@bakery/database';
import {
  ingredient,
  laborRate,
  pricingRule,
  product,
  productCost,
  productPrice,
  recipe,
  recipeImage,
  recipeIngredient,
  recipeTool,
  tool,
  uom,
  uomConversion,
} from '@bakery/database/schema';
import type { CreateRecipeDto, UpdateRecipeDto } from '@bakery/shared-schemas';
import { badRequest, notFound } from '../../lib/errors';
import { resolveRecipeIngredient, resolveRecipeTool } from './master-data-resolver.service';

type DbClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

const COMPLEXITY_MULTIPLIER: Record<number, number> = {
  1: 1.0,
  2: 1.1,
  3: 1.2,
  4: 1.35,
  5: 1.5,
};

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(0.9999, Math.max(0, n));
}

async function convertQty(
  tx: DbClient,
  qty: number,
  fromUomId: string,
  toUomId: string,
  ingredientId: string,
): Promise<number> {
  if (fromUomId === toUomId) return qty;

  const find = async (scopeIngredientId: string | null) => {
    const rows = await tx
      .select({
        fromUomId: uomConversion.fromUomId,
        toUomId: uomConversion.toUomId,
        factor: uomConversion.conversionFactor,
      })
      .from(uomConversion)
      .where(
        scopeIngredientId
          ? eq(uomConversion.ingredientId, scopeIngredientId)
          : sql`${uomConversion.ingredientId} IS NULL`,
      );

    for (const c of rows) {
      const factor = toNum(c.factor, NaN);
      if (!Number.isFinite(factor) || factor <= 0) continue;
      if (c.fromUomId === fromUomId && c.toUomId === toUomId) return qty * factor;
      if (c.fromUomId === toUomId && c.toUomId === fromUomId) return qty / factor;
    }
    return undefined;
  };

  const specific = await find(ingredientId);
  if (specific !== undefined) return specific;
  const global = await find(null);
  if (global !== undefined) return global;

  throw badRequest(`Konversi UOM tidak ditemukan untuk bahan ${ingredientId}`);
}

async function getLatestLaborRate(tx: DbClient): Promise<number> {
  const [row] = await tx
    .select({ ratePerHour: laborRate.ratePerHour })
    .from(laborRate)
    .orderBy(desc(laborRate.effectiveDate), desc(laborRate.createdAt))
    .limit(1);
  return toNum(row?.ratePerHour, 0);
}

export async function calculateRecipeHpp(
  tx: DbClient,
  params: {
    productId: string;
    difficultyLevel: number;
    estimatedLaborMinutes: number;
    riskBufferPercentage: number; // decimal 0..1
    ingredients: { ingredientId: string; quantity: number; uomId: string }[];
    tools: { toolId: string; quantity: number }[];
  },
) {
  const complexityMultiplier = COMPLEXITY_MULTIPLIER[params.difficultyLevel] ?? 1.0;
  const riskBufferPercentage = clamp01(params.riskBufferPercentage);

  let materialCost = 0;
  for (const line of params.ingredients) {
    const [ing] = await tx
      .select({
        id: ingredient.id,
        purchaseUomId: ingredient.purchaseUomId,
        standardReferencePrice: ingredient.standardReferencePrice,
      })
      .from(ingredient)
      .where(eq(ingredient.id, line.ingredientId))
      .limit(1);
    if (!ing) throw badRequest(`Bahan tidak ditemukan: ${line.ingredientId}`);
    const qtyInPurchaseUom = await convertQty(tx, line.quantity, line.uomId, ing.purchaseUomId, ing.id);
    materialCost += qtyInPurchaseUom * toNum(ing.standardReferencePrice, 0);
  }

  const ratePerHour = await getLatestLaborRate(tx);
  const laborCost = (params.estimatedLaborMinutes / 60) * ratePerHour;

  let toolDepreciation = 0;
  for (const line of params.tools) {
    const [t] = await tx
      .select({ id: tool.id, purchaseCost: tool.purchaseCost, usefulLife: tool.usefulLife })
      .from(tool)
      .where(eq(tool.id, line.toolId))
      .limit(1);
    if (!t) throw badRequest(`Alat tidak ditemukan: ${line.toolId}`);
    const costPerUse = toNum(t.purchaseCost, 0) / Math.max(1e-9, toNum(t.usefulLife, 1));
    toolDepreciation += costPerUse * Math.max(1, toNum(line.quantity, 1));
  }

  const adjustedLaborCost = laborCost * complexityMultiplier;
  const subtotal = materialCost + adjustedLaborCost + toolDepreciation;
  const hpp = subtotal * (1 + riskBufferPercentage);

  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  return {
    materialCost: round2(materialCost).toFixed(2),
    laborCost: round2(laborCost).toFixed(2),
    toolDepreciation: round2(toolDepreciation).toFixed(2),
    complexityMultiplier: complexityMultiplier.toFixed(3),
    riskBufferPercentage: riskBufferPercentage.toFixed(4),
    hpp: round2(hpp).toFixed(2),
  };
}

async function getLatestRiskBuffer(tx: DbClient, productId: string): Promise<string> {
  const [row] = await tx
    .select({ riskBufferPercentage: productCost.riskBufferPercentage })
    .from(productCost)
    .where(eq(productCost.productId, productId))
    .orderBy(desc(productCost.calculatedAt))
    .limit(1);
  return row?.riskBufferPercentage ?? '0.1000';
}

export async function getRecipeDetail(id: string) {
  const [row] = await db.select().from(recipe).where(eq(recipe.id, id)).limit(1);
  if (!row) throw notFound('Resep tidak ditemukan');

  const [ingredients, tools, images, riskBufferPercentage] = await Promise.all([
    db
      .select({
        id: recipeIngredient.id,
        recipeId: recipeIngredient.recipeId,
        ingredientId: recipeIngredient.ingredientId,
        quantity: recipeIngredient.quantity,
        uomId: recipeIngredient.uomId,
        notes: recipeIngredient.notes,
        ingredient,
        uom,
      })
      .from(recipeIngredient)
      .innerJoin(ingredient, eq(recipeIngredient.ingredientId, ingredient.id))
      .innerJoin(uom, eq(recipeIngredient.uomId, uom.id))
      .where(eq(recipeIngredient.recipeId, id)),
    db
      .select({
        id: recipeTool.id,
        recipeId: recipeTool.recipeId,
        toolId: recipeTool.toolId,
        quantity: recipeTool.quantity,
        tool,
      })
      .from(recipeTool)
      .innerJoin(tool, eq(recipeTool.toolId, tool.id))
      .where(eq(recipeTool.recipeId, id)),
    db.select().from(recipeImage).where(eq(recipeImage.recipeId, id)),
    getLatestRiskBuffer(db, row.productId),
  ]);

  return { ...row, riskBufferPercentage, ingredients, tools, images };
}

export async function listRecipes(params: { page: number; pageSize: number; q?: string; productId?: string }) {
  const { page, pageSize, productId } = params;
  const conditions = [];
  if (productId) conditions.push(eq(recipe.productId, productId));
  const where = conditions.length ? and(...conditions) : undefined;

  const base = db.select().from(recipe);
  const countBase = db.select({ total: sql<number>`count(*)` }).from(recipe);
  const [rows, totalRows] = await Promise.all([
    (where ? base.where(where) : base)
      .orderBy(desc(recipe.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    where ? countBase.where(where) : countBase,
  ]);
  const total = Number(totalRows[0]?.total ?? 0);
  return {
    data: rows,
    pagination: {
      page,
      limit: pageSize,
      total,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

async function upsertProductCost(tx: DbClient, productId: string, calc: Awaited<ReturnType<typeof calculateRecipeHpp>>) {
  await tx.insert(productCost).values({
    productId,
    materialCost: calc.materialCost,
    laborCost: calc.laborCost,
    toolDepreciation: calc.toolDepreciation,
    complexityMultiplier: calc.complexityMultiplier,
    riskBufferPercentage: calc.riskBufferPercentage,
    hpp: calc.hpp,
  });
}

async function syncPricingAndProduct(
  tx: DbClient,
  params: {
    productId: string;
    hpp: string;
    targetMarginPercentage?: string | undefined;
    finalBasePrice?: string | undefined;
    activateProduct?: boolean | undefined;
  },
) {
  const hppNum = toNum(params.hpp, 0);
  const marginProvided = params.targetMarginPercentage !== undefined;
  const marginNum = marginProvided ? clamp01(toNum(params.targetMarginPercentage, 0)) : undefined;
  // pricing_rule.productId is nullable unique (per-product) in schema
  if (marginNum !== undefined) {
    const marginStr = marginNum.toFixed(4);
    const [existingRule] = await tx
      .select({ id: pricingRule.id })
      .from(pricingRule)
      .where(eq(pricingRule.productId, params.productId))
      .limit(1);
    if (existingRule) {
      await tx
        .update(pricingRule)
        .set({ targetMarginPercentage: marginStr, updatedAt: new Date() })
        .where(eq(pricingRule.id, existingRule.id));
    } else {
      await tx.insert(pricingRule).values({
        productId: params.productId,
        targetMarginPercentage: marginStr,
      });
    }

    const recommended = marginNum > 0 && marginNum < 1 ? hppNum / (1 - marginNum) : hppNum;
    const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    await tx.insert(productPrice).values({
      productId: params.productId,
      hpp: round2(hppNum).toFixed(2),
      targetMargin: marginStr,
      recommendedPrice: round2(recommended).toFixed(2),
    });
  }

  const productUpdates: Partial<typeof product.$inferInsert> = { updatedAt: new Date() };
  let hasProductUpdate = false;
  if (params.finalBasePrice !== undefined) {
    // Kontrak: finalBasePrice adalah harga jual PER UNIT SKU (bukan harga 1 batch mentah).
    // UI resep mengirim nilai per-unit; jangan kalikan/bagi ulang di sini.
    const priceNum = Math.max(0, toNum(params.finalBasePrice, 0));
    const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    productUpdates.basePrice = round2(priceNum).toFixed(2);
    hasProductUpdate = true;
  }
  if (params.activateProduct !== undefined) {
    productUpdates.isActive = params.activateProduct;
    hasProductUpdate = true;
  }
  if (hasProductUpdate) {
    await tx.update(product).set(productUpdates).where(eq(product.id, params.productId));
  }
}

export async function createRecipe(input: CreateRecipeDto) {
  const created = await db.transaction(async (tx) => {
    const riskBufferPercentage = clamp01(toNum(input.riskBufferPercentage ?? '0.1', 0.1));

    const [dup] = await tx
      .select({ id: recipe.id })
      .from(recipe)
      .where(and(eq(recipe.productId, input.productId), eq(recipe.version, input.version ?? '1.0')))
      .limit(1);
    if (dup) throw badRequest(`Versi ${input.version ?? '1.0'} sudah ada untuk produk ini`);

    const [row] = await tx
      .insert(recipe)
      .values({
        productId: input.productId,
        version: input.version ?? '1.0',
        preparationSteps: input.preparationSteps ?? '',
        difficultyLevel: input.difficultyLevel ?? 1,
        estimatedLaborMinutes: String(input.estimatedLaborMinutes ?? '0'),
        isComplete: input.isComplete ?? false,
      })
      .returning();
    if (!row) throw new Error('Gagal membuat resep');

    const ingredientsInput = input.ingredients ?? [];
    const toolsInput = input.tools ?? [];
    const imagesInput = input.images ?? [];

    const resolvedIngredients: Array<{ ingredientId: string; quantity: string; uomId: string; notes: string | null }> = [];
    for (const l of ingredientsInput) {
      resolvedIngredients.push(await resolveRecipeIngredient(tx, l as any));
    }
    const resolvedTools: Array<{ toolId: string; quantity: number }> = [];
    for (const l of toolsInput) {
      resolvedTools.push(await resolveRecipeTool(tx, l as any));
    }

    if (resolvedIngredients.length > 0) {
      await tx.insert(recipeIngredient).values(
        resolvedIngredients.map((l) => ({
          recipeId: row.id,
          ingredientId: l.ingredientId,
          quantity: String(l.quantity),
          uomId: l.uomId,
          notes: l.notes ?? null,
        })),
      );
    }
    if (resolvedTools.length > 0) {
      await tx.insert(recipeTool).values(
        resolvedTools.map((l) => ({
          recipeId: row.id,
          toolId: l.toolId,
          quantity: l.quantity ?? 1,
        })),
      );
    }
    if (imagesInput.length > 0) {
      await tx.insert(recipeImage).values(
        imagesInput.map((img) => ({
          recipeId: row.id,
          imageUrl: img.imageUrl,
          caption: img.caption ?? null,
        })),
      );
    }

    const calc = await calculateRecipeHpp(tx, {
      productId: row.productId,
      difficultyLevel: row.difficultyLevel,
      estimatedLaborMinutes: toNum(row.estimatedLaborMinutes, 0),
      riskBufferPercentage,
      ingredients: resolvedIngredients.map((l) => ({ ingredientId: l.ingredientId, quantity: toNum(l.quantity, 0), uomId: l.uomId })),
      tools: resolvedTools.map((l) => ({ toolId: l.toolId, quantity: l.quantity ?? 1 })),
    });
    await upsertProductCost(tx, row.productId, calc);
    await tx.update(recipe).set({ baselineCost: calc.hpp, baselineCostUpdatedAt: new Date() }).where(eq(recipe.id, row.id));
    await syncPricingAndProduct(tx, {
      productId: row.productId,
      hpp: calc.hpp,
      targetMarginPercentage: input.targetMarginPercentage,
      finalBasePrice: input.finalBasePrice,
      activateProduct: input.activateProduct,
    });

    return row;
  });

  return getRecipeDetail(created.id);
}

export async function updateRecipe(id: string, input: UpdateRecipeDto) {
  const [prev] = await db.select().from(recipe).where(eq(recipe.id, id)).limit(1);
  if (!prev) throw notFound('Resep tidak ditemukan');

  await db.transaction(async (tx) => {
    const nextProductId = input.productId ?? prev.productId;
    const nextVersion = input.version ?? prev.version;
    if (nextProductId !== prev.productId || nextVersion !== prev.version) {
      const [dup] = await tx
        .select({ id: recipe.id })
        .from(recipe)
        .where(and(eq(recipe.productId, nextProductId), eq(recipe.version, nextVersion), sql`${recipe.id} <> ${id}`))
        .limit(1);
      if (dup) throw badRequest(`Versi ${nextVersion} sudah ada untuk produk ini`);
    }

    const updates: Partial<typeof recipe.$inferInsert> = {};
    if (input.productId !== undefined) updates.productId = input.productId;
    if (input.version !== undefined) updates.version = input.version;
    if (input.preparationSteps !== undefined) updates.preparationSteps = input.preparationSteps;
    if (input.difficultyLevel !== undefined) updates.difficultyLevel = input.difficultyLevel;
    if (input.estimatedLaborMinutes !== undefined) updates.estimatedLaborMinutes = String(input.estimatedLaborMinutes);
    if (input.isComplete !== undefined) updates.isComplete = input.isComplete;
    updates.updatedAt = new Date();
    await tx.update(recipe).set(updates).where(eq(recipe.id, id));

    if (input.ingredients !== undefined) {
      await tx.delete(recipeIngredient).where(eq(recipeIngredient.recipeId, id));
      if (input.ingredients.length > 0) {
        const resolvedIngredients: Array<{ ingredientId: string; quantity: string; uomId: string; notes: string | null }> = [];
        for (const l of input.ingredients) resolvedIngredients.push(await resolveRecipeIngredient(tx, l as any));
        await tx.insert(recipeIngredient).values(
          resolvedIngredients.map((l) => ({
            recipeId: id,
            ingredientId: l.ingredientId,
            quantity: String(l.quantity),
            uomId: l.uomId,
            notes: l.notes ?? null,
          })),
        );
      }
    }
    if (input.tools !== undefined) {
      await tx.delete(recipeTool).where(eq(recipeTool.recipeId, id));
      if (input.tools.length > 0) {
        const resolvedTools: Array<{ toolId: string; quantity: number }> = [];
        for (const l of input.tools) resolvedTools.push(await resolveRecipeTool(tx, l as any));
        await tx.insert(recipeTool).values(
          resolvedTools.map((l) => ({ recipeId: id, toolId: l.toolId, quantity: l.quantity ?? 1 })),
        );
      }
    }
    if (input.images !== undefined) {
      await tx.delete(recipeImage).where(eq(recipeImage.recipeId, id));
      if (input.images.length > 0) {
        await tx.insert(recipeImage).values(
          input.images.map((img) => ({ recipeId: id, imageUrl: img.imageUrl, caption: img.caption ?? null })),
        );
      }
    }

    const [nextRow] = await tx.select().from(recipe).where(eq(recipe.id, id)).limit(1);
    if (!nextRow) throw notFound('Resep tidak ditemukan');
    const ings = await tx.select().from(recipeIngredient).where(eq(recipeIngredient.recipeId, id));
    const tls = await tx.select().from(recipeTool).where(eq(recipeTool.recipeId, id));
    const riskBufferPercentage = clamp01(
      toNum(input.riskBufferPercentage ?? (await getLatestRiskBuffer(tx, nextRow.productId)), 0.1),
    );
    const calc = await calculateRecipeHpp(tx, {
      productId: nextRow.productId,
      difficultyLevel: nextRow.difficultyLevel,
      estimatedLaborMinutes: toNum(nextRow.estimatedLaborMinutes, 0),
      riskBufferPercentage,
      ingredients: ings.map((l) => ({ ingredientId: l.ingredientId, quantity: toNum(l.quantity, 0), uomId: l.uomId })),
      tools: tls.map((l) => ({ toolId: l.toolId, quantity: toNum(l.quantity, 1) })),
    });
    await upsertProductCost(tx, nextRow.productId, calc);
    await tx.update(recipe).set({ baselineCost: calc.hpp, baselineCostUpdatedAt: new Date() }).where(eq(recipe.id, id));
    await syncPricingAndProduct(tx, {
      productId: nextRow.productId,
      hpp: calc.hpp,
      targetMarginPercentage: input.targetMarginPercentage,
      finalBasePrice: input.finalBasePrice,
      activateProduct: input.activateProduct,
    });
  });

  return getRecipeDetail(id);
}

export async function deleteRecipe(id: string) {
  const [existing] = await db.select({ id: recipe.id }).from(recipe).where(eq(recipe.id, id)).limit(1);
  if (!existing) throw notFound('Resep tidak ditemukan');
  await db.delete(recipe).where(eq(recipe.id, id));
}
