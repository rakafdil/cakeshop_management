-- Dev seed for cakeshop_api (Neon branch: development)
-- Safe to re-run: uses fixed IDs + ON CONFLICT where possible.
-- Model: product.base_price = harga jual PER 1 UNIT SKU.
--        productionType=batch => batch_size = hasil unit jual per 1 batch resep.

BEGIN;

-- ---------------------------------------------------------------------------
-- 0) Normalize existing data to SKU/batch model
-- ---------------------------------------------------------------------------
UPDATE product
SET batch_size = 1,
    updated_at = NOW()
WHERE production_type = 'unit'
  AND (batch_size IS NULL OR batch_size <> 1);

-- Keep Chiffon as batch example (12 pcs per batch), but ensure per-unit base price.
-- If old data accidentally stored full-batch price, audit before changing manually.
UPDATE product
SET batch_size = 12,
    base_price = CASE
      WHEN base_price IS NULL OR base_price::numeric <= 0 THEN '25000.00'
      ELSE base_price
    END,
    updated_at = NOW()
WHERE id = '47699e2b-efee-40f6-8f1d-907676d54a10';

-- ---------------------------------------------------------------------------
-- 1) UOMs (existing IDs preserved)
-- ---------------------------------------------------------------------------
INSERT INTO uom (id, name, symbol, type) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Gram', 'g', 'mass'),
  ('10000000-0000-4000-8000-000000000002', 'Kilogram', 'kg', 'mass'),
  ('10000000-0000-4000-8000-000000000003', 'Mililiter', 'ml', 'volume'),
  ('10000000-0000-4000-8000-000000000004', 'Liter', 'L', 'volume'),
  ('10000000-0000-4000-8000-000000000005', 'Pieces', 'pcs', 'count'),
  ('10000000-0000-4000-8000-000000000006', 'Sendok Teh', 'sdt', 'volume'),
  ('10000000-0000-4000-8000-000000000007', 'Sendok Makan', 'sdm', 'volume')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  symbol = EXCLUDED.symbol,
  type = EXCLUDED.type;

-- ---------------------------------------------------------------------------
-- 2) Categories
-- ---------------------------------------------------------------------------
INSERT INTO product_category (id, name, description) VALUES
  ('d04cc2b8-e3b2-4597-ae47-2569f1de43c1', 'Bolu', 'Kue bolu rumahan'),
  ('27f4d13e-1381-4b24-a41a-fe3806299ab8', 'Cake', 'Cake potong/loyang'),
  ('90e29ae7-16a6-42c8-af3f-734438aa24a5', 'Choux', 'Pastry choux/sus'),
  ('33b43922-a6c1-48de-bc2c-2757104157b1', 'Cookie', 'Kukis'),
  ('0b7b47fa-fb28-4695-afe5-c18e2b2c43c0', 'Cream', 'Olahan cream'),
  ('003c7572-22f2-46ef-b27b-86e41c827749', 'Cumcum', 'Kue cumcum'),
  ('1345751d-fe3c-480a-b23c-81fb9aab1826', 'Gorengan', 'Snack goreng'),
  ('56b26874-09b7-4566-b821-723ae80fc851', 'Jajanan Pasar', 'Kue tradisional'),
  ('fb1a91f5-0ec9-4756-bf87-2dcacbca1dd2', 'Karipap', 'Pastel karipap'),
  ('8abd232a-f279-413a-9bd7-1316cf9834f3', 'Kroket Kentang', 'Kroket'),
  ('e127ae14-e210-46b2-a745-d40209c2c82e', 'Kue Basah', 'Kue basah'),
  ('d3cdb5ff-66b0-4959-a3d9-ce4158d90746', 'Kue Gurih', 'Snack gurih'),
  ('98e6aefd-64c3-42d3-bbf5-318eef61d03c', 'Kue Panggang', 'Kue panggang'),
  ('1daa44d8-4008-448e-8f88-c547bdc98fd1', 'Kue Sus', 'Kue sus'),
  ('760ff58c-f9db-48c8-bcbb-edb7df2d8aa6', 'Kue Tradisional', 'Kue tradisional Indonesia'),
  ('d45c8cc8-ac8a-4812-9b90-13e7c0f10fdf', 'Lemper', 'Lemper'),
  ('d512b2b5-ad6b-4f08-9ae9-55ec7b50470d', 'Pastel', 'Pastel'),
  ('1ce66103-2906-4f17-9614-6972b8cfdd9c', 'Pastry', 'Pastry'),
  ('9ca1430c-fb52-4b00-822d-4a015f79b9f3', 'Sarimuka Ketan', 'Kue sarimuka'),
  ('ea4be7d1-29dd-4454-9287-a82d8ebd5e20', 'Snack Box', 'Paket snack box'),
  ('aef7b29f-592f-483b-b0e6-ff445a1721c4', 'Sus Maker', 'Sus maker')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

-- ---------------------------------------------------------------------------
-- 3) Ingredients (upsert existing sample IDs)
-- ---------------------------------------------------------------------------
INSERT INTO ingredient (id, name, purchase_uom_id, current_stock, minimum_stock, is_active, standard_reference_price) VALUES
  ('30000000-0000-4000-8000-000000000001', 'Tepung Terigu', '10000000-0000-4000-8000-000000000002', 25, 5, true, 15000.00),
  ('30000000-0000-4000-8000-000000000002', 'Gula Pasir', '10000000-0000-4000-8000-000000000002', 20, 5, true, 18000.00),
  ('30000000-0000-4000-8000-000000000003', 'Telur', '10000000-0000-4000-8000-000000000005', 120, 24, true, 2500.00),
  ('30000000-0000-4000-8000-000000000004', 'Butter', '10000000-0000-4000-8000-000000000002', 10, 2, true, 80000.00),
  ('30000000-0000-4000-8000-000000000005', 'Susu Cair', '10000000-0000-4000-8000-000000000004', 12, 2, true, 22000.00),
  ('8ce61ba1-84a6-44df-86f3-ddb2860f6e66', 'Air Jeruk Nipis', '10000000-0000-4000-8000-000000000003', 500, 100, true, 500.00),
  ('859814d5-4ed3-49cc-98a5-9c03f218c5c6', 'Butter Mix Margarine', '10000000-0000-4000-8000-000000000001', 5000, 500, true, 96.50),
  ('912c9045-e732-4ef2-be28-aa114cb04b0f', 'Coklat Bubuk', '10000000-0000-4000-8000-000000000001', 1000, 200, true, 180.00),
  ('b03b3528-19e2-48ef-97bb-25769dd6f425', 'Essence Vanilla', '10000000-0000-4000-8000-000000000003', 250, 50, true, 300.00),
  ('7c3e4d07-4440-46d1-95ae-222dff12f621', 'Gula Halus', '10000000-0000-4000-8000-000000000001', 3000, 500, true, 17.50),
  ('2e744fef-9c0d-4fdc-a300-e3f6f17547a5', 'Kuning Telur', '10000000-0000-4000-8000-000000000001', 2000, 200, true, 90.00),
  ('22b2973d-896e-46fe-b13b-0e5459fce069', 'Pasta Coklat', '10000000-0000-4000-8000-000000000001', 500, 100, true, 220.00),
  ('c0e2d2e5-0fb1-4f6b-91d5-8f24d1df50d3', 'Putih Telur', '10000000-0000-4000-8000-000000000001', 3000, 300, true, 45.00),
  ('5d38f66a-388f-4a78-bcae-616d957ce91c', 'Rhum', '10000000-0000-4000-8000-000000000003', 250, 50, true, 350.00),
  ('ab7590cf-c350-49d4-8dbb-51dbb9e4b12d', 'Susu Bubuk', '10000000-0000-4000-8000-000000000001', 2000, 250, true, 120.00),
  ('21d68cb6-0350-47da-ae47-634fd43a035b', 'Susu Kental Manis', '10000000-0000-4000-8000-000000000003', 1000, 200, true, 45.00),
  ('a468d6ae-6977-4429-8fca-d56c1c09a411', 'Terigu Protein Rendah', '10000000-0000-4000-8000-000000000001', 10000, 1000, true, 16.00)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  purchase_uom_id = EXCLUDED.purchase_uom_id,
  standard_reference_price = EXCLUDED.standard_reference_price,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 4) Tools (upsert existing sample IDs)
-- ---------------------------------------------------------------------------
INSERT INTO tool (id, name, purchase_cost, useful_life) VALUES
  ('30b415ed-d506-4782-ab02-633d84df8754', 'Bread Knife Monna Bakeware', 85000.00, 200.00),
  ('0945b046-70f6-4566-b2fb-834db83fd816', 'Classic Pan Signora', 220000.00, 300.00),
  ('05e9b9a4-f1a4-4332-bac6-0f0d38fc7f38', 'Hand Mixer Signora', 350000.00, 500.00),
  ('40000000-0000-4000-8000-000000000003', 'Loyang Kue', 150000.00, 300.00),
  ('40000000-0000-4000-8000-000000000001', 'Mixer', 1500000.00, 500.00),
  ('777da8b7-aa4a-4bb5-82fa-3c4fd27fbfa2', 'Mixer La Forte', 2800000.00, 800.00),
  ('40000000-0000-4000-8000-000000000002', 'Oven', 5000000.00, 2000.00),
  ('662328e5-d50c-4d87-aab1-8c576d82272b', 'Oven De Vinci Signora', 4200000.00, 1500.00),
  ('3a2608fe-22d1-4320-b406-d25c9b1ed1e0', 'Pengaduk Whisk', 45000.00, 200.00),
  ('6759a984-6a28-4dea-ad89-fd471a1a5e3e', 'Spatula Monna Bakeware', 35000.00, 200.00),
  ('c3dcd2d9-451b-47b5-b9b9-63e27f030549', 'Sumpit', 5000.00, 100.00)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  purchase_cost = EXCLUDED.purchase_cost,
  useful_life = EXCLUDED.useful_life;

-- ---------------------------------------------------------------------------
-- 5) Products (normalize + seed harga per unit SKU)
-- ---------------------------------------------------------------------------
INSERT INTO product (id, name, description, production_type, batch_size, fulfillment_type, lead_time_hours, market_segment, base_price, is_active)
VALUES
  ('f33a5996-80b5-4770-878f-589462c640c9', 'Bolu Gulung — Original', 'Bolu gulung klasik lembut.', 'unit', 1, 'hybrid', 24, 'everyday_budget', 45000.00, true),
  ('eaa1d00e-7582-481e-8195-5f9e05a52a4b', 'Bolu — Original', 'Bolu original rumahan.', 'unit', 1, 'hybrid', 24, 'everyday_budget', 35000.00, true),
  ('b4cb1bd1-7c7b-4abd-948a-9ed4af1602f7', 'Buttercake — Original', 'Buttercake harum butter.', 'unit', 1, 'hybrid', 24, 'everyday_budget', 55000.00, true),
  ('b7e084c4-fa9d-454a-ba84-408905a947ae', 'Cake Marmer — Original', 'Cake marmer lembut.', 'unit', 1, 'hybrid', 24, 'everyday_budget', 60000.00, true),
  ('47699e2b-efee-40f6-8f1d-907676d54a10', 'Chiffon Cake — Original', 'Chiffon cake; 1 batch menghasilkan 12 potong.', 'batch', 12, 'hybrid', 24, 'everyday_budget', 25000.00, true),
  ('4f1b10ae-6c40-4f9f-84c6-e8fe74a726f3', 'Cookie', 'Cookie butter renyah.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 18000.00, true),
  ('9569dca7-66be-47d7-84ae-0bbaab283cd8', 'Cumcum — Vla Vanila', 'Cumcum isi vla vanila.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 8000.00, true),
  ('ddb50b70-d917-4eb0-b016-0a690e8cbfc5', 'Karipap — Ayam Kentang Wortel', 'Karipap isi ayam kentang wortel.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 7000.00, true),
  ('6103ae58-37a4-4f78-baa9-8f82a94ca8e7', 'Kroket Kentang — Ayam Wortel', 'Kroket kentang isi ayam wortel.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 7000.00, true),
  ('981922ab-9fe5-4863-9c6c-274a902647ce', 'Kue Sus — Buah', 'Kue sus isi vla buah.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 10000.00, true),
  ('37e0cab6-5b6b-49ff-ae2c-024bb8fb7d0f', 'Kue Sus — Vla Vanila', 'Kue sus isi vla vanila.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 8000.00, true),
  ('d3189f36-9223-4a7b-b8e8-14ca9b285a5b', 'Lemper — Ayam', 'Lemper isi ayam.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 8000.00, true),
  ('ae9b357d-c541-41b3-a77a-04d7a52e8d18', 'Pastel — Sayur', 'Pastel isi sayur.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 7000.00, true),
  ('38cae849-0ba0-4048-a8b1-f07872169c07', 'Sarimuka Ketan — Gula Merah', 'Sarimuka ketan gula merah.', 'unit', 1, 'hybrid', 24, 'everyday_budget', 9000.00, true),
  ('1f0f0b35-aa36-4e05-9233-3528e0b9141f', 'Sus Maker — Ayam', 'Sus maker isi ayam.', 'unit', 1, 'ready_stock', 0, 'everyday_budget', 9000.00, true)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  production_type = EXCLUDED.production_type,
  batch_size = EXCLUDED.batch_size,
  fulfillment_type = EXCLUDED.fulfillment_type,
  lead_time_hours = EXCLUDED.lead_time_hours,
  market_segment = EXCLUDED.market_segment,
  base_price = EXCLUDED.base_price,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 6) Product-category map (idempotent)
-- ---------------------------------------------------------------------------
INSERT INTO product_category_map (product_id, category_id) VALUES
  ('f33a5996-80b5-4770-878f-589462c640c9', 'd04cc2b8-e3b2-4597-ae47-2569f1de43c1'),
  ('eaa1d00e-7582-481e-8195-5f9e05a52a4b', 'd04cc2b8-e3b2-4597-ae47-2569f1de43c1'),
  ('b4cb1bd1-7c7b-4abd-948a-9ed4af1602f7', '27f4d13e-1381-4b24-a41a-fe3806299ab8'),
  ('b7e084c4-fa9d-454a-ba84-408905a947ae', '27f4d13e-1381-4b24-a41a-fe3806299ab8'),
  ('47699e2b-efee-40f6-8f1d-907676d54a10', '27f4d13e-1381-4b24-a41a-fe3806299ab8'),
  ('4f1b10ae-6c40-4f9f-84c6-e8fe74a726f3', '33b43922-a6c1-48de-bc2c-2757104157b1'),
  ('9569dca7-66be-47d7-84ae-0bbaab283cd8', '003c7572-22f2-46ef-b27b-86e41c827749'),
  ('ddb50b70-d917-4eb0-b016-0a690e8cbfc5', 'fb1a91f5-0ec9-4756-bf87-2dcacbca1dd2'),
  ('6103ae58-37a4-4f78-baa9-8f82a94ca8e7', '8abd232a-f279-413a-9bd7-1316cf9834f3'),
  ('981922ab-9fe5-4863-9c6c-274a902647ce', '1daa44d8-4008-448e-8f88-c547bdc98fd1'),
  ('37e0cab6-5b6b-49ff-ae2c-024bb8fb7d0f', '1daa44d8-4008-448e-8f88-c547bdc98fd1'),
  ('d3189f36-9223-4a7b-b8e8-14ca9b285a5b', 'd45c8cc8-ac8a-4812-9b90-13e7c0f10fdf'),
  ('ae9b357d-c541-41b3-a77a-04d7a52e8d18', 'd512b2b5-ad6b-4f08-9ae9-55ec7b50470d'),
  ('38cae849-0ba0-4048-a8b1-f07872169c07', '9ca1430c-fb52-4b00-822d-4a015f79b9f3'),
  ('1f0f0b35-aa36-4e05-9233-3528e0b9141f', 'aef7b29f-592f-483b-b0e6-ff445a1721c4')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 7) Labor rate (keep existing; add baseline if missing)
-- ---------------------------------------------------------------------------
INSERT INTO labor_rate (id, rate_per_hour, effective_date)
VALUES ('50000000-0000-4000-8000-000000000001', 25000.00, '2026-01-01')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 8) Sample customers
-- ---------------------------------------------------------------------------
INSERT INTO customer (id, name, email, phone, address)
VALUES
  ('60000000-0000-4000-8000-000000000001', 'Budi Santoso', 'budi@example.com', '081234567890', 'Jl. Mawar No. 1, Bandung'),
  ('60000000-0000-4000-8000-000000000002', 'Sari Dewi', 'sari@example.com', '081298765432', 'Jl. Melati No. 2, Bandung')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  email = EXCLUDED.email,
  phone = EXCLUDED.phone,
  address = EXCLUDED.address,
  updated_at = NOW();

COMMIT;

-- ---------------------------------------------------------------------------
-- Audit after seed (from docs/sku-unit-pricing-batch-migration-audit.sql)
-- ---------------------------------------------------------------------------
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
