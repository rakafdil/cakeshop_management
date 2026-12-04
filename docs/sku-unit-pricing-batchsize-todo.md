# SKU Unit Pricing + Batch Size Normalization TODO

Tujuan: konsistenkan model **1 Product = 1 SKU (satuan jual)**, **1 Recipe = 1 batch produksi dapur**, dan `batchSize = hasil unit jual per 1 batch resep`.

## Keputusan
- `product.basePrice` selalu = harga jual per 1 unit SKU.
- HPP resep = total HPP 1 batch; HPP per unit jual = `HPP resep / effectiveBatchSize`.
- `productionType=unit` => `batchSize=1`; `productionType=batch` => `batchSize >= 1` (integer).
- Recipe page boleh punya simulator porsi sementara (tidak disimpan). `recipe` tidak punya `batchSize`.
- `finalBasePrice` dari recipe save tidak boleh menimpa `product.basePrice` dengan harga batch mentah.

## Checklist

### 1) Validasi/normalisasi data & API
- [x] Normalisasi `batchSize` di shared schema create/update product (`unit => 1`, `batch => integer >= 1`) + superRefine/transform.
- [x] Guard/normalisasi `batchSize` di backend product service (defense in depth, create + update).
- [x] Pastikan kalkulasi HPP per unit aman dari `batchSize` null/0 (`effectiveBatchSize`) di UI pricing/product/recipe.

### 2) Pricing UI (per unit jual)
- [x] `ProductPricingSection.tsx`: hitung pakai `hppPerUnit`; input/label harga jual per unit; tampilkan ringkasan batch saat `productionType=batch`.
- [x] `products.form.tsx`: `unit` sembunyikan/lock batchSize=1; `batch` label "Hasil Unit per Batch"; ringkasan HPP per unit + omzet/profit batch.

### 3) Recipe pricing/save
- [x] `RecipePricingPanel.tsx`: tambah simulator "hasil unit per batch" (sementara, tidak persist) untuk lihat HPP/harga per unit.
- [x] `recipe.service.ts`: kontrak `finalBasePrice` dipertegas sebagai harga jual per unit SKU (tidak batch mentah); simpan per-unit.
- [x] `recipes.form.tsx`: kirim `productBatchSize` ke panel; payload final price tetap per-unit SKU.

### 4) Data lama / migrasi
- [x] Siapkan SQL audit kandidat produk batch yang `basePrice` masih bermakna harga batch penuh (`docs/sku-unit-pricing-batch-migration-audit.sql`).
- [x] Audit manual data produksi (Neon `production` / `cakeshop_api`, 2026-12-04): 15 produk, 0 order_item, 0 resep complete. Tidak ada kandidat batch (`batch_size > 1` dan `base_price > 0`) untuk konversi harga.
- [x] Data-fix terkontrol dijalankan hanya yang aman: 14 produk `unit` dengan `batch_size NULL` dinormalisasi ke `batch_size=1`. **Tidak ada** konversi `base_price / batch_size` karena tidak ada kandidat tervalidasi.
- [x] Verifikasi pasca-fix: audit kandidat batch = 0 row; tidak ada order existing yang terdampak. Sisa 1 produk batch non-aktif (`Cake Marmer — Original`, `batch_size NULL`, `base_price 0`) dibiarkan untuk diisi manual saat produk/batch size ditentukan (API/schema baru akan menolak batch tanpa batch size).

### 5) Verifikasi
- [x] Typecheck package terkait lulus (`shared-schemas`, `api`, `dashboard`).
- [x] Test otomatis lulus/ditambah: `catalog.test.ts` (normalisasi/validasi batchSize), `recipe-scan.test.ts`, `recipe-hpp.test.ts`, `recipe-form-draft.test.ts`.
- [ ] Cek manual UI product form + recipe form + order price.

## Catatan risiko
- Migrasi data berisiko salah konversi jika ada produk batch yang `basePrice`-nya sudah per unit. Wajib audit sebelum update massal.
- Jangan simpan simulator porsi resep ke tabel `recipe`; recipe tetap batch produksi.
- `product.basePrice` setelah perubahan ini harus dibaca sebagai harga per unit SKU di semua modul (order sudah pakai `basePrice * qty`).
