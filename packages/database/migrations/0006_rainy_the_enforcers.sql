ALTER TABLE "product" ALTER COLUMN "base_price" SET DEFAULT '0';--> statement-breakpoint
ALTER TABLE "product" ALTER COLUMN "is_active" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "batch_size" integer;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "lead_time_hours" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "minimum_budget_threshold" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "ingredient" ADD COLUMN "standard_reference_price" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "ingredient_price_history" ADD COLUMN "actual_purchase_price" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "ingredient_price_history" ADD COLUMN "is_discounted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ingredient_price_history" ADD COLUMN "price_type" varchar(30) DEFAULT 'STANDARD' NOT NULL;--> statement-breakpoint
ALTER TABLE "recipe" ADD COLUMN "baseline_cost" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "recipe" ADD COLUMN "baseline_cost_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "ck_product_batch_size" CHECK ("product"."batch_size" IS NULL OR "product"."batch_size" > 0);--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "ck_product_lead_time" CHECK ("product"."lead_time_hours" >= 0);--> statement-breakpoint
ALTER TABLE "ingredient" ADD CONSTRAINT "ck_ingredient_standard_ref_price" CHECK ("ingredient"."standard_reference_price" >= 0);--> statement-breakpoint
ALTER TABLE "ingredient_price_history" ADD CONSTRAINT "ck_iph_actual_purchase_price" CHECK ("ingredient_price_history"."actual_purchase_price" >= 0);--> statement-breakpoint
ALTER TABLE "recipe" ADD CONSTRAINT "ck_recipe_baseline_cost" CHECK ("recipe"."baseline_cost" >= 0);