-- Production UOM + global conversion seed (idempotent)
-- Run on cakeshop_api. Safe to re-run.
-- Global conversions only (ingredient_id IS NULL). Ingredient-specific conversions should be created by AI/manual flow.

BEGIN;

INSERT INTO uom (id,name,symbol,type) VALUES
  ('20000000-0000-4000-8000-000000000001','Miligram','mg','weight'),
  ('20000000-0000-4000-8000-000000000002','Gram','g','weight'),
  ('20000000-0000-4000-8000-000000000003','Ons','ons','weight'),
  ('20000000-0000-4000-8000-000000000004','Kilogram','kg','weight'),
  ('20000000-0000-4000-8000-000000000010','Mililiter','ml','volume'),
  ('20000000-0000-4000-8000-000000000011','Liter','l','volume'),
  ('20000000-0000-4000-8000-000000000012','Sendok Teh','sdt','volume'),
  ('20000000-0000-4000-8000-000000000013','Sendok Makan','sdm','volume'),
  ('20000000-0000-4000-8000-000000000014','Cup','cup','volume'),
  ('20000000-0000-4000-8000-000000000015','Tetes','tetes','volume'),
  ('20000000-0000-4000-8000-000000000020','Pcs','pcs','count'),
  ('20000000-0000-4000-8000-000000000021','Butir','butir','count'),
  ('20000000-0000-4000-8000-000000000022','Lusin','lzn','count'),
  ('20000000-0000-4000-8000-000000000023','Pack','pack','count'),
  ('20000000-0000-4000-8000-000000000024','Sachet','sachet','count'),
  ('20000000-0000-4000-8000-000000000025','Kaleng','kaleng','count'),
  ('20000000-0000-4000-8000-000000000026','Buah','buah','count'),
  ('20000000-0000-4000-8000-000000000027','Lembar','lembar','count'),
  ('20000000-0000-4000-8000-000000000028','Potong','potong','count'),
  ('20000000-0000-4000-8000-000000000029','Bungkus','bungkus','count'),
  ('20000000-0000-4000-8000-000000000030','Botol','botol','count'),
  ('20000000-0000-4000-8000-000000000031','Slice','slice','count'),
  ('20000000-0000-4000-8000-000000000032','Ikat','ikat','count')
ON CONFLICT (symbol) DO UPDATE SET name=EXCLUDED.name, type=EXCLUDED.type;

-- Global conversions (both directions where useful)
INSERT INTO uom_conversion (id, ingredient_id, from_uom_id, to_uom_id, conversion_factor)
SELECT gen_random_uuid(), NULL, f.id, t.id, v.factor
FROM (VALUES
  ('kg','g',1000::numeric),
  ('g','kg',0.001::numeric),
  ('g','mg',1000::numeric),
  ('mg','g',0.001::numeric),
  ('ons','g',100::numeric),
  ('g','ons',0.01::numeric),
  ('kg','ons',10::numeric),
  ('ons','kg',0.1::numeric),
  ('l','ml',1000::numeric),
  ('ml','l',0.001::numeric),
  ('sdm','ml',15::numeric),
  ('ml','sdm',0.06666667::numeric),
  ('sdt','ml',5::numeric),
  ('ml','sdt',0.2::numeric),
  ('sdm','sdt',3::numeric),
  ('sdt','sdm',0.33333333::numeric),
  ('cup','ml',240::numeric),
  ('ml','cup',0.00416667::numeric),
  ('cup','sdm',16::numeric),
  ('sdm','cup',0.0625::numeric),
  ('cup','sdt',48::numeric),
  ('sdt','cup',0.02083333::numeric),
  ('l','sdm',66.66666667::numeric),
  ('sdm','l',0.015::numeric),
  ('l','sdt',200::numeric),
  ('sdt','l',0.005::numeric),
  ('lzn','pcs',12::numeric),
  ('pcs','lzn',0.08333333::numeric),
  ('lzn','butir',12::numeric),
  ('butir','lzn',0.08333333::numeric)
) AS v(from_symbol,to_symbol,factor)
JOIN uom f ON lower(f.symbol)=lower(v.from_symbol)
JOIN uom t ON lower(t.symbol)=lower(v.to_symbol)
ON CONFLICT (from_uom_id, to_uom_id) WHERE ingredient_id IS NULL
DO UPDATE SET conversion_factor = EXCLUDED.conversion_factor;

COMMIT;
