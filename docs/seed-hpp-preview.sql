-- Seed data for recipe live HPP preview testing.
-- Safe to re-run: uses fixed UUIDs + ON CONFLICT.
-- Run with: psql "$DATABASE_URL" -f docs/seed-hpp-preview.sql

BEGIN;

-- UOMs
INSERT INTO uom (id, name, symbol, type) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Gram',      'g',   'mass'),
  ('10000000-0000-4000-8000-000000000002', 'Kilogram',  'kg',  'mass'),
  ('10000000-0000-4000-8000-000000000003', 'Mililiter', 'ml',  'volume'),
  ('10000000-0000-4000-8000-000000000004', 'Liter',     'L',   'volume'),
  ('10000000-0000-4000-8000-000000000005', 'Pieces',    'pcs', 'count')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, symbol = EXCLUDED.symbol, type = EXCLUDED.type;

-- Global UOM conversions
INSERT INTO uom_conversion (id, ingredient_id, from_uom_id, to_uom_id, conversion_factor) VALUES
  ('20000000-0000-4000-8000-000000000001', NULL, '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 1000),
  ('20000000-0000-4000-8000-000000000002', NULL, '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000003', 1000)
ON CONFLICT (id) DO UPDATE SET
  ingredient_id = EXCLUDED.ingredient_id, from_uom_id = EXCLUDED.from_uom_id,
  to_uom_id = EXCLUDED.to_uom_id, conversion_factor = EXCLUDED.conversion_factor;

-- Ingredients (standard_reference_price per purchase UOM)
INSERT INTO ingredient (
  id, name, purchase_uom_id, standard_reference_price, current_stock, minimum_stock, is_active
) VALUES
  ('30000000-0000-4000-8000-000000000001', 'Tepung Terigu', '10000000-0000-4000-8000-000000000002', 15000.00, 10, 2, true),
  ('30000000-0000-4000-8000-000000000002', 'Gula Pasir',    '10000000-0000-4000-8000-000000000002', 18000.00,  8, 2, true),
  ('30000000-0000-4000-8000-000000000003', 'Telur',         '10000000-0000-4000-8000-000000000005',  2500.00, 30, 6, true),
  ('30000000-0000-4000-8000-000000000004', 'Butter',        '10000000-0000-4000-8000-000000000002', 80000.00,  2, 1, true),
  ('30000000-0000-4000-8000-000000000005', 'Susu Cair',     '10000000-0000-4000-8000-000000000004', 22000.00,  5, 1, true)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, purchase_uom_id = EXCLUDED.purchase_uom_id,
  standard_reference_price = EXCLUDED.standard_reference_price,
  current_stock = EXCLUDED.current_stock, minimum_stock = EXCLUDED.minimum_stock,
  is_active = EXCLUDED.is_active, updated_at = NOW();

-- Ingredient-specific conversion: 1 pcs telur = 60 g
INSERT INTO uom_conversion (id, ingredient_id, from_uom_id, to_uom_id, conversion_factor) VALUES
  ('20000000-0000-4000-8000-000000000003',
   '30000000-0000-4000-8000-000000000003',
   '10000000-0000-4000-8000-000000000005',
   '10000000-0000-4000-8000-000000000001',
   60)
ON CONFLICT (id) DO UPDATE SET
  ingredient_id = EXCLUDED.ingredient_id, from_uom_id = EXCLUDED.from_uom_id,
  to_uom_id = EXCLUDED.to_uom_id, conversion_factor = EXCLUDED.conversion_factor;

-- Tools (cost_per_use is generated; do not insert it)
INSERT INTO tool (id, name, purchase_cost, useful_life) VALUES
  ('40000000-0000-4000-8000-000000000001', 'Mixer',      1500000.00, 500),
  ('40000000-0000-4000-8000-000000000002', 'Oven',       5000000.00, 2000),
  ('40000000-0000-4000-8000-000000000003', 'Loyang Kue',  150000.00, 300)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, purchase_cost = EXCLUDED.purchase_cost, useful_life = EXCLUDED.useful_life;

-- Labor rate (latest effective_date used by preview/API)
INSERT INTO labor_rate (id, rate_per_hour, effective_date) VALUES
  ('50000000-0000-4000-8000-000000000001', 20000.00, CURRENT_DATE)
ON CONFLICT (id) DO UPDATE SET
  rate_per_hour = EXCLUDED.rate_per_hour, effective_date = EXCLUDED.effective_date;

COMMIT;

-- Sanity checks
SELECT 'uom' AS tbl, count(*) AS seeded FROM uom WHERE id::text LIKE '10000000-%'
UNION ALL SELECT 'ingredient', count(*) FROM ingredient WHERE id::text LIKE '30000000-%'
UNION ALL SELECT 'tool', count(*) FROM tool WHERE id::text LIKE '40000000-%'
UNION ALL SELECT 'labor_rate', count(*) FROM labor_rate WHERE id::text LIKE '50000000-%'
UNION ALL SELECT 'uom_conversion', count(*) FROM uom_conversion WHERE id::text LIKE '20000000-%';