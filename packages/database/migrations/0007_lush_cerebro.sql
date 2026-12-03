ALTER TABLE "uom_conversion" DROP CONSTRAINT "uom_conversion_from_uom_id_to_uom_id_unique";--> statement-breakpoint
ALTER TABLE "uom_conversion" ADD COLUMN "ingredient_id" uuid;--> statement-breakpoint
ALTER TABLE "uom_conversion" ADD CONSTRAINT "uom_conversion_ingredient_id_ingredient_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredient"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_uom_conversion_global" ON "uom_conversion" USING btree ("from_uom_id","to_uom_id") WHERE "uom_conversion"."ingredient_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_uom_conversion_ingredient" ON "uom_conversion" USING btree ("ingredient_id","from_uom_id","to_uom_id") WHERE "uom_conversion"."ingredient_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_uom_conversion_ingredient" ON "uom_conversion" USING btree ("ingredient_id");