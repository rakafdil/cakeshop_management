# Incident Production: API 500/CORS & Upload Gambar 403 (2026-11-30)

## Ringkasan

- **Gejala awal**: Dashboard production mendapat `500 Internal Server Error` dan browser menampilkan `blocked by CORS policy` pada GET `/api/products|ingredients|tools|uoms?pageSize=100`.
- **Gejala upload**: `POST /api/products/upload-image` gagal dengan `INTERNAL_ERROR`/502, detail berisi `DOMParser is not defined` dan response storage `403 Forbidden` HTML.
- **Dampak**: Data dashboard gagal dimuat, upload gambar produk gagal.
- **Status snapshot 2026-11-30**: Pada saat itu smoke test 11/11 pass dan upload `cookies.jpg` 3x 201 OK.
- **Status terkini (follow-up 2026-12-01)**: Penyebab dashboard tidak mencapai API setelah push terkonfirmasi sebagai `VITE_API_URL` yang tidak masuk ke build; dashboard sudah di-deploy ulang dengan URL API yang benar. Upload storage masih intermiten `403` dan penyebabnya belum terkonfirmasi.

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

1. **Insiden DB/CORS 2026-11-30**: DB client `postgres-js`/konfigurasi awal tidak stabil untuk Cloudflare Workers; jalur query mengalami masalah koneksi pada isolat Worker. Ini ditangani dengan Neon serverless driver.
2. **Insiden upload 403**: akar penyebab penolakan 403 belum diketahui. `DOMParser is not defined` hanya menutupi detail respons saat SDK mem-parse HTML error. Opsi checksum dan retry/reset client mengurangi risiko kompatibilitas, tetapi belum terbukti menghilangkan kegagalan intermiten.

## Perubahan Kode

| File | Perubahan | Alasan |
| --- | --- | --- |
| `packages/database/src/client.ts` | Ganti client ke `@neondatabase/serverless` `Pool` + `drizzle-orm/neon-serverless`; set `neonConfig.poolQueryViaFetch = true`; set `webSocketConstructor` bila ada. | Query biasa lewat HTTP fetch (stabil di CF Workers), transaksi tetap didukung Pool. |
| `packages/database/package.json` | Tambah dependency `@neondatabase/serverless`. | Dibutuhkan driver Neon serverless. |
| `apps/api/src/lib/storage.ts` | Bersihkan pesan error DOMParser untuk client; set checksum ke `WHEN_REQUIRED`; retry upload dan reset singleton S3 client saat gagal. | Mitigasi kompatibilitas S3; bukan bukti bahwa penyebab 403 sudah diselesaikan. |
| `scripts/smoke-deployment.mjs` | Smoke test production memverifikasi URL/key dan bytes; kini berhenti jika upload gagal atau respons tidak lengkap. | Mencegah operasi produk tanpa gambar dan hasil PASS lanjutan yang membingungkan. |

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

## Follow-up (2026-12-01): upload intermiten, URL kanonis, dan verifikasi ulang

### Gejala dan temuan

- Smoke dan upload dari dashboard pernah menerima `502` dengan storage `HTTP 403` serta body HTML generik. AWS SDK di Worker menambahkan noise `DOMParser is not defined` saat mem-parse respons itu.
- Setelah enam secret storage disinkronkan dari konfigurasi lokal yang sudah diuji ke Cloudflare Worker dan GitHub Actions, upload Worker masih sempat mendapat `403`. Karena itu, secret mismatch tidak terbukti sebagai akar penyebab.
- Log Neon Storage tidak mencatat request yang gagal pada waktu reproduksi tersebut. Ini menunjukkan respons mungkin berasal dari lapisan sebelum pencatatan operasi bucket, tetapi belum cukup untuk menentukan komponen yang menolak request.
- Setelah API di-deploy ulang, upload berikutnya berhasil. Reproduksi setelah itu juga sempat mengalami `Failed to fetch`/CORS pada request create produk dari browser; request tersebut tidak terlihat di `wrangler tail`. Kegagalan edge/jalur jaringan masih merupakan hipotesis, bukan akar masalah terkonfirmasi.

### Akar masalah URL gambar dan perubahan

Masalah URL lama berbeda dari kegagalan upload: sebagian row produk menyimpan URL tanpa prefix bucket (`/katalog/`), sedangkan URL publik objek harus berbentuk `<public-base>/<bucket>/<key>`. Perubahan untuk upload baru:

- Riwayat implementasi menunjukkan Dashboard dapat membangun ulang URL dari `VITE_STORAGE_PUBLIC_URL`, sehingga prefix bucket bisa hilang. Ini penyebab paling mungkin untuk URL lama, tetapi belum dibuktikan untuk setiap row.
- API membangun URL publik kanonis; bucket ditambahkan kecuali public base sudah berakhir dengan nama bucket.
- API tidak memakai endpoint S3 privat sebagai fallback URL publik; tanpa public base, URL diarahkan ke API image proxy.
- Dashboard memakai URL dari respons API dan tidak membangun ulang URL memakai `VITE_STORAGE_PUBLIC_URL`.
- Upload beberapa gambar dari dashboard dilakukan berurutan.
- Upload API saat ini mencoba maksimal 5 kali dan mereset singleton S3 client setelah gagal; jeda retry bertambah 400 ms tiap attempt. Ini belum membuat 403 konsisten hilang.
- API mencatat header respons yang aman untuk diagnosis (`server`, `cf-ray`, `via`, dan request ID), tanpa mencatat nilai credential.
- Fetch storage yang benar-benar gagal tidak lagi disamarkan sebagai `404`; hanya object-not-found yang dikembalikan sebagai `404`, sedangkan kegagalan upstream menjadi `502`.
- Smoke test berhenti setelah upload gagal atau respons upload tidak memiliki URL/key.

Migrasi dua row yang disebut pada follow-up 2026-11-30 hanya mencakup row tersebut; pemeriksaan 2026-12-01 masih menemukan setidaknya satu row lama dengan URL tanpa `/katalog/`. Data lama belum dimigrasikan secara menyeluruh.

### Sinkronisasi konfigurasi

Pada 2026-12-01, enam setting storage berikut disalin dari `apps/api/.env` ke secret Cloudflare Worker `cakeshop-api` dan GitHub Actions. Nilai secret tidak disimpan di dokumentasi:

- `AWS_REGION`
- `AWS_ENDPOINT_URL_S3`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `S3_BUCKET_NAME`
- `S3_PUBLIC_BASE_URL`

Parsing dotenv diverifikasi cocok untuk keenam nama tersebut. Kredensial lokal memiliki scope storage read/write dan operasi Put/Get/Delete lokal berhasil. Ini memverifikasi konfigurasi lokal, bukan bukti bahwa sinkronisasi secret merupakan penyebab kegagalan Worker.

### Deploy dan verifikasi

- API deploy terbaru: `cakeshop-api`, version `6ea8f132-309c-4d7b-8cbc-b1b796c54141`; health endpoint merespons `200`.
- Setelah deploy, production upload merespons `201`; public URL mengembalikan `200` dan 68 bytes yang identik dengan bytes upload.
- Produk uji berhasil dibuat dan dibaca (`201`/`200`); `imageUrl` dan `imageUrls[0]` sama persis dengan URL objek, dan API image proxy mengembalikan bytes yang sama (`200`). Produk serta object uji dihapus dan cleanup diverifikasi.
- Satu siklus serial berikutnya juga berhasil sampai cleanup. Pada siklus selanjutnya upload berhasil, tetapi create produk dari browser mengalami CORS/`Failed to fetch`; object uji yang tertinggal dihapus, dan tidak ada produk uji tersisa.
- Tes terarah: storage URL tests `3/3`, dashboard endpoint test `1/1`, API typecheck, dashboard build, `node --check scripts/smoke-deployment.mjs`, dan simulasi smoke 502 yang memverifikasi product creation dilewati semuanya lulus.

### Status dan tindak lanjut

- URL untuk upload baru dan kecocokan URL DB/fetch sudah terverifikasi pada siklus yang berhasil.
- Upload dari Worker tetap belum terbukti konsisten; jangan menganggap HTTP 403 telah terselesaikan hanya karena deploy atau satu siklus smoke berhasil.
- Jika gagal terulang, ambil `wrangler tail cakeshop-api --format pretty` pada waktu reproduksi dan cocokkan header respons aman/request ID dengan `neon logs query --source storage --since 15m`. Jangan mencetak atau menambahkan nilai secret ke log.
- Migrasikan row lama yang URL-nya tidak memiliki prefix bucket setelah daftar row/object diverifikasi; jangan mengubah URL secara massal tanpa memastikan object key benar-benar ada.

## Follow-up (2026-12-01): dashboard tidak mencapai API setelah push

### Akar masalah terkonfirmasi

- Workflow yang berjalan setelah push membangun dashboard menggunakan `vars.VITE_API_URL`, tetapi repository menyimpan `VITE_API_URL` sebagai GitHub Actions Secret dan tidak memiliki repository Variable bernama sama.
- Karena nilai build kosong, `apps/dashboard/src/lib/api.ts` jatuh ke fallback production relatif `/api`. Request dari dashboard lalu menuju host dashboard, bukan API Worker.
- Reproduksi live: `GET https://cakeshop-dashboard.../api/health` menghasilkan `404` HTML, sementara `GET https://cakeshop-api.../api/health` menghasilkan `200`. API sendiri tidak down; client dashboard salah memilih base URL.

### Perbaikan

- Workflow di worktree diubah agar mengambil `VITE_API_URL` dari `secrets.VITE_API_URL`. Perubahan workflow ini belum dipush; push berikutnya diperlukan agar deploy Actions berikutnya memakai sumber yang benar.
- Dashboard dibangun ulang dan di-deploy manual dengan API URL yang benar; versi aktif `aad4edfc-044d-48c2-9161-0d419a6ba6bd`. Bundle production memuat origin API Worker.
- Smoke API production sesudah push lulus `15/15`, termasuk upload `201`, URL objek dan URL database yang sama, fetch bytes yang identik, serta cleanup produk uji.

### Status storage terpisah

- Setelah smoke `15/15`, upload lain pada `2026-12-01T12:09:57Z` kembali gagal `502`/storage `403`. Respons mencatat `server: cloudflare` dan `cf-ray: a631fc81cf2e0425-HKG`.
- Tidak ada operasi yang cocok pada log Neon Storage untuk request gagal tersebut. Jadi dashboard base URL yang keliru menjelaskan request dashboard yang jatuh ke `404`, tetapi tidak menjelaskan atau menyelesaikan `403` dari upload API; penyebab 403 masih perlu ditelusuri terpisah.
- Verifikasi UI langsung pada `2026-12-01T12:19Z`: login dashboard berhasil, form produk memakai bundle yang mengarah ke API Worker, lalu upload PNG uji 68 byte gagal dua kali dengan `502` dan body storage `403`. Percobaan kedua mencatat `cf-ray: a6320adabac484ca-HKG`; tidak ada operasi terkait pada log Neon Storage.
- Karena upload gagal sebelum `POST /api/products`, tidak ada row produk uji yang dibuat. Draft lokal browser direset dan sesi dashboard di-logout setelah pengujian.
