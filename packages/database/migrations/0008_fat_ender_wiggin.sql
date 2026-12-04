ALTER TABLE "ingredient" ADD COLUMN IF NOT EXISTS "standard_purchase_qty" numeric(14, 3) DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "ingredient_price_history" ADD COLUMN IF NOT EXISTS "purchase_qty" numeric(14, 3) DEFAULT '1' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "ingredient" ADD CONSTRAINT "ck_ingredient_standard_purchase_qty" CHECK ("ingredient"."standard_purchase_qty" > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "ingredient_price_history" ADD CONSTRAINT "ck_iph_purchase_qty" CHECK ("ingredient_price_history"."purchase_qty" > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;