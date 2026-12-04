-- Audit kandidat produk batch yang base_price-nya kemungkinan masih = harga 1 batch penuh.
-- JANGAN langsung UPDATE massal tanpa review manual.
-- Model baru: product.base_price = harga jual PER 1 UNIT SKU.

-- 1) Audit kandidat
SELECT
  id,
  name,
  production_type,
  batch_size,
  base_price AS base_price_current,
  ROUND((base_price::numeric / NULLIF(batch_size, 0))::numeric, 2) AS base_price_per_unit_candidate,
  (base_price::numeric / NULLIF(batch_size, 0)) AS raw_division
FROM product
WHERE production_type = 'batch'
  AND batch_size IS NOT NULL
  AND batch_size > 1
  AND base_price IS NOT NULL
  AND base_price::numeric > 0
ORDER BY updated_at DESC;

-- 2) Setelah diverifikasi manual, jalankan UPDATE untuk ID yang benar-benar masih batch-price.
-- Contoh (GANTI daftar id):
-- BEGIN;
-- UPDATE product
-- SET base_price = ROUND((base_price::numeric / batch_size)::numeric, 0)::text,
--     updated_at = NOW()
-- WHERE id IN ('00000000-0000-0000-0000-000000000000')
--   AND production_type = 'batch'
--   AND batch_size > 1;
-- -- Verifikasi:
-- SELECT id, name, batch_size, base_price FROM product WHERE id IN ('00000000-0000-0000-0000-000000000000');
-- COMMIT;
