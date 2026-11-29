// packages/database/src/schema/product.ts
import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  text,
  decimal,
  boolean,
  timestamp,
  index,
  primaryKey,
  check,
  integer,
} from "drizzle-orm/pg-core";
import {
  productionTypeEnum,
  marketSegmentEnum,
  fulfillmentTypeEnum,
} from "./enums";

export const product = pgTable(
  "product",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    imageUrl: text("image_url"),
    imageUrls: text("image_urls")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    productionType: productionTypeEnum("production_type").notNull(),
    // + FR-PIM-05: Ukuran kelipatan batch (mis. 12 pcs/batch), null jika productionType = 'unit'
    batchSize: integer("batch_size"),
    fulfillmentType: fulfillmentTypeEnum("fulfillment_type")
      .notNull()
      .default("hybrid"),
    // + FR-FBA-07 & FR-OCS-10: Minimum waktu persiapan (jam) untuk Pre-Order / Custom
    leadTimeHours: integer("lead_time_hours").notNull().default(0),
    marketSegment: marketSegmentEnum("market_segment").notNull(),
    // + FR-OCS-06: Batas minimum budget untuk segmen premium_artisan sebelum masuk review
    minimumBudgetThreshold: decimal("minimum_budget_threshold", {
      precision: 14,
      scale: 2,
    }),
    basePrice: decimal("base_price", { precision: 14, scale: 2 })
      .notNull()
      .default("0"),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_product_active")
      .on(t.isActive)
      .where(sql`${t.isActive} = true`),
    index("idx_product_market_segment").on(t.marketSegment),
    check("ck_product_base_price", sql`${t.basePrice} >= 0`),
    check("ck_product_batch_size", sql`${t.batchSize} IS NULL OR ${t.batchSize} > 0`),
    check("ck_product_lead_time", sql`${t.leadTimeHours} >= 0`),
  ],
);

export const productCategory = pgTable("product_category", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 150 }).notNull(),
  description: text("description"),
});

export const productCategoryMap = pgTable(
  "product_category_map",
  {
    productId: uuid("product_id")
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => productCategory.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.categoryId] }),
    index("idx_pcm_category").on(t.categoryId),
  ],
);
