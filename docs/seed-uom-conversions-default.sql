-- Default/global UOM conversions for production.
-- Safe to re-run: does not overwrite existing UOM rows; inserts global conversions idempotently.
-- Adjusted to match production UOMs (symbol/type as-is).
--
-- Run:
--   psql "$DATABASE_URL" -f docs/seed-uom-conversions-default.sql

BEGIN;

-- Ensure required UOMs exist (do not overwrite existing prod data)
INSERT INTO uom (name, symbol, type) VALUES
  ('Gram',      'g',      'weight'),
  ('Kilogram',  'kg',     'weight'),
  ('Mililiter', 'ml',     'volume'),
  ('Liter',     'l',      'volume'),
  ('Pcs',       'pcs',    'count'),
  ('Lusin',     'lzn',    'count'),
  ('Butir',     'butir',  'count'),
  ('Pack',      'pack',   'count'),
  ('Sachet',    'sachet', 'count'),
  ('Kaleng',    'kaleng', 'count')
ON CONFLICT (symbol) DO NOTHING;

-- Global conversions (ingredient_id IS NULL). Idempotent via partial unique index.
INSERT INTO uom_conversion (ingredient_id, from_uom_id, to_uom_id, conversion_factor)
SELECT NULL, f.id, t.id, v.factor
FROM (
  VALUES
    ('kg',  'g',   1000::numeric),
    ('l',   'ml',  1000::numeric),
    ('lzn', 'pcs',   12::numeric)
) AS v(from_symbol, to_symbol, factor)
JOIN uom f ON f.symbol = v.from_symbol
JOIN uom t ON t.symbol = v.to_symbol
ON CONFLICT (from_uom_id, to_uom_id) WHERE ingredient_id IS NULL DO NOTHING;

COMMIT;

-- Verify
SELECT f.symbol AS from_symbol, t.symbol AS to_symbol, c.conversion_factor
FROM uom_conversion c
JOIN uom f ON f.id = c.from_uom_id
JOIN uom t ON t.id = c.to_uom_id
WHERE c.ingredient_id IS NULL
ORDER BY f.symbol, t.symbol;