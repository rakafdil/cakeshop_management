# Incident Production: API 500/CORS & Upload Gambar 403 (2026-11-30)

## Ringkasan

- **Gejala awal**: Dashboard production mendapat `500 Internal Server Error` dan browser menampilkan `blocked by CORS policy` pada GET `/api/products|ingredients|tools|uoms?pageSize=100`.
- **Gejala upload**: `POST /api/products/upload-image` gagal dengan `INTERNAL_ERROR`/502, detail berisi `DOMParser is not defined` dan response storage `403 Forbidden` HTML.
- **Dampak**: Data dashboard gagal dimuat, upload gambar produk gagal.
- **Status akhir**: Terverifikasi fix di production. Smoke test 11/11 pass; upload `cookies.jpg` 3x 201 OK.

## Bukti / Diagnosa

### 1) Crash Worker 1101

- Respons Cloudflare 1101 (`Worker threw exception`) tidak membawa header CORS, sehingga browser melaporkan CORS padahal akar masalahnya crash worker.
- Log/observasi menunjukkan error DB pada jalur postgres-js di Worker (`PostgresJsPreparedQuery.queryWithCache` / ketidakstabilan koneksi Workers).
- Endpoint health/auth bisa OK, endpoint yang query DB intermiten 1101/500.

### 2) Upload 403 dari storage

`wrangler tail` menangkap:

- `OPTIONS /api/products/upload-image` 204
- `POST /api/products/upload-image` 502
- Log: `[storage] uploadProductImage failed` dengan `DOMParser is not defined`, `Deserialization error...`, `httpStatus: 403`, body HTML `<h1>403 Forbidden</h1>`.

Artinya request sampai API dan lolos auth/CSRF, tapi AWS SDK v3 gagal parse respons error storage di runtime Worker (tidak ada `DOMParser`) dan storage endpoint mengembalikan 403 HTML intermiten.

## Root Cause

1. **DB client tidak cocok/stabil untuk Cloudflare Workers** saat memakai `postgres-js`/konfigurasi awal; koneksi TCP/WebSocket Pool bermasalah di isolat Worker.
2. **S3-compatible upload intermiten 403** + **AWS SDK error parsing di Worker**. SDK mencoba deserialize error response dan melempar `DOMParser is not defined`, menutupi error asli. Penyebab 403 intermiten diatasi dengan opsi checksum kompatibel dan retry/reset client.

## Perubahan Kode

| File | Perubahan | Alasan |
| --- | --- | --- |
| `packages/database/src/client.ts` | Ganti client ke `@neondatabase/serverless` `Pool` + `drizzle-orm/neon-serverless`; set `neonConfig.poolQueryViaFetch = true`; set `webSocketConstructor` bila ada. | Query biasa lewat HTTP fetch (stabil di CF Workers), transaksi tetap didukung Pool. |
| `packages/database/package.json` | Tambah dependency `@neondatabase/serverless`. | Dibutuhkan driver Neon serverless. |
| `apps/api/src/lib/storage.ts` | Bersihkan pesan error DOMParser untuk client; log detail mentah; set `requestChecksumCalculation/responseChecksumValidation: "WHEN_REQUIRED"`; retry 1x upload dan reset singleton S3 client saat gagal. | Hindari noise DOMParser, tingkatkan kompatibilitas S3-compatible (Neon/Tigris/R2), tangani 403/transient. |
| `scripts/smoke-deployment.mjs` | Tambah smoke test deployment frontend->backend/API production. | Bukti end-to-end setelah deploy. |

## Config / Secret / Env yang Terlibat

> Jangan commit nilai secret. Pastikan hanya nama/tujuan yang terdokumentasi.

### Cloudflare Worker API (`cakeshop-api`)

**Vars/bindings** (lihat `apps/api/wrangler.jsonc`):
- `COOKIE_SECURE`
- `CORS_ORIGIN`

**Secrets** (set via Wrangler/Cloudflare dashboard, bukan di repo):
- `API_DATABASE_URL`
- `JWT_SECRET` / cookie/auth secret sesuai env API
- `AWS_REGION`
- `AWS_ENDPOINT_URL_S3`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `S3_BUCKET_NAME`
- `S3_PUBLIC_BASE_URL`

### Database

- `API_DATABASE_URL` harus menunjuk Neon/Postgres yang valid. Untuk Neon serverless driver, gunakan connection string Neon; `poolQueryViaFetch` membuat query biasa stabil di Worker.

## Command yang Dipakai

```powershell
# Install dependency setelah menambah @neondatabase/serverless
bun install

# Typecheck API
bun run --filter @bakery/api typecheck

# Deploy API ke Cloudflare Workers
cd apps/api
bunx wrangler deploy

# Tail log production saat reproduksi
cd apps/api
bunx wrangler tail cakeshop-api --format pretty

# Smoke test production (pakai cookie yang sudah login)
$env:SMOKE_COOKIE="ck_token=<token>; ck_csrf=<csrf>"
bun scripts/smoke-deployment.mjs

# Alternatif smoke test dengan login kredensial
$env:SMOKE_EMAIL="user@example.com"
$env:SMOKE_PASSWORD="..."
bun scripts/smoke-deployment.mjs
```

## Verifikasi

Smoke test lulus 11/11:

- `GET /api/health` 200
- `GET /api/auth/me` 200
- `GET /api/product-categories?pageSize=100` 200
- `GET /api/uoms?pageSize=100` 200
- `GET /api/ingredients?pageSize=100` 200
- `GET /api/tools?pageSize=100` 200
- `GET /api/products?pageSize=100` 200
- `POST /api/products/upload-image` 201
- `POST /api/products` 201
- `GET /api/products/:id` 200
- `DELETE /api/products/:id` 204

Upload file nyata `apps/web/src/assets/cookies.jpg` ke production: 3x 201 OK setelah fix.

## Catatan Dashboard

- Jika incognito bisa tapi browser normal masih gagal setelah API fix, kemungkinan cache JS/service worker lama. Clear site data domain dashboard, unregister service worker, tutup tab, buka ulang.
- Perbaikan dashboard sebelumnya (draft tidak hilang saat gagal simpan, CSRF retry, logout resilient, kategori React Query staleTime) perlu deploy dashboard agar live.

## Follow-up (2026-11-30): URL gambar & hapus image saat product dihapus

### Masalah tambahan

- URL gambar di DB/response: `https://...storage...neon.tech/products/<id>.jpg` (hilang prefix bucket `katalog/`), sehingga fetch 404. URL yang benar: `https://...storage...neon.tech/katalog/products/<id>.jpg`.
- Saat product dihapus, object image di storage tidak ikut terhapus.

### Fix

- `apps/api/src/lib/storage.ts`
  - Bangun public URL sebagai `<publicBase>/<bucket>/<key>` (idempotent jika base sudah mengandung bucket).
  - Tambah `extractProductImageKey()` dan `deleteProductImagesByUrls()` (best-effort delete, log error, tidak gagalkan delete DB).
- `apps/api/src/modules/catalog/product.service.ts`
  - `deleteProduct()` ambil `imageUrl/imageUrls`, hapus row product, lalu hapus object S3 terkait.

### Data fix

- 2 record product existing diperbaiki: `image_url/image_urls` ditambah prefix `/katalog/` pada host Neon storage.

### Verifikasi

- `bun run --filter @bakery/api typecheck` pass.
- Deploy: `cakeshop-api` version `b79b71f1-98ad-47a9-9763-aee9d9f3ff9b`.
- Cek URL: `/products/...` -> 404, `/katalog/products/...` -> 200.
