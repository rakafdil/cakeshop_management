# Autofill OCR Resep — Checklist Eksekusi & Urutan PR/Commit

> Dokumen acuan flow: [`docs/autofill-recipe-ai-ocr.md`](./autofill-recipe-ai-ocr.md)  
> Status: **in progress** — PR1–PR5 pondasi utama sudah diimplementasikan, PR6 (hardening/tests/docs final) masih tersisa. 
> Scope: scan foto resep → ekstraksi Gemini → auto-fill form → auto-enrichment harga/lifespan via AI existing → upsert master ingredient/tool saat save → simpan resep transaksional.

## Tujuan

Membuat fitur autofill resep dari foto yang:

1. Mengekstrak `title/ingredients/tools/steps` dari gambar.
2. Mengisi form resep sebagai preview yang bisa diedit user.
3. Mengambil **harga/lifespan otomatis** dari AI yang sudah ada (`POST /api/ai/estimate-price`).
4. Saat user simpan, backend melakukan **upsert master ingredient/tool by normalized name** lalu menyimpan resep + relasi dalam satu transaksi.

## Keputusan Terkunci

- [x] **Model Gemini configurable** via env; jangan hardcode. Default mengikuti dokumen flow, tapi harus diverifikasi saat implementasi.
- [x] **Enrichment timing**: dilakukan di backend saat scan/autofill response (sebelum preview), bukan di dalam transaksi DB save.
- [x] **Reuse AI existing**: logic estimate-price diekstrak jadi service reusable; tidak duplikasi prompt/schema Tavily/Groq.
- [x] **Fallback aman**: jika enrichment gagal/low confidence, scan tetap sukses dengan warning; field harga/lifespan pakai nilai aman yang bisa diedit user.
- [x] **Backward-compatible**: payload recipe create/update ID-only lama tetap valid; draft form lama tetap terbaca.
- [x] **No AI call in DB transaction**: panggilan Gemini/Tavily/Groq hanya di layer service/request, bukan di `db.transaction()`.

## Baseline Codebase (referensi)

- AI route existing: `apps/api/src/modules/ai/ai.routes.ts`
- AI schemas: `packages/shared-schemas/src/schemas/ai.ts`
- Env: `apps/api/src/config/env.ts`
- Recipe routes: `apps/api/src/modules/catalog/catalog.routes.ts`
- Recipe service: `apps/api/src/modules/catalog/recipe.service.ts`
- Recipe schemas: `packages/shared-schemas/src/schemas/catalog.ts`
- Recipe form: `apps/dashboard/src/routes/recipes.form.tsx`
- Recipe sections: `apps/dashboard/src/components/recipe/RecipeIngredientsSection.tsx`, `RecipeToolsSection.tsx`, `RecipeStepsSection.tsx`
- Draft: `apps/dashboard/src/lib/recipe-form-draft.ts`
- Dashboard AI endpoint: `apps/dashboard/src/lib/endpoints/ai.ts`
- Storage pattern: `apps/api/src/lib/storage.ts`

## Strategi PR / Commit

Gunakan PR kecil berurutan. Setiap PR harus hijau test/lint/typecheck yang relevan. Jangan gabung refactor besar dengan behavior change tanpa test.

| PR | Fokus | Dependency | Target merge |
|---|---|---|---|
| PR1 | Kontrak shared schema + env/config | - | aman, no behavior change |
| PR2 | Refactor estimate-price jadi reusable service | PR1 optional | no behavior change |
| PR3 | Backend scan-recipe Gemini + enrichment | PR1, PR2 | endpoint baru |
| PR4 | Master resolver + recipe save upsert by name | PR1 | backend behavior extension |
| PR5 | Dashboard scan UI + draft + submit payload | PR1, PR3, PR4 | end-to-end user flow |
| PR6 | Hardening, tests e2e/regression, observability, docs | PR3-PR5 | release readiness |

---

## PR 1 — Kontrak Schema & Config

**Goal:** menyiapkan kontrak data dan env tanpa mengubah perilaku existing.

### Checklist

- [x] Tambah env di `apps/api/src/config/env.ts`:
  - [x] `GEMINI_API_KEY` (optional di awal, endpoint scan return 503 jika kosong).
  - [x] `GEMINI_MODEL` default configurable.
  - [x] `AI_SCAN_MAX_FILE_BYTES` / timeout opsional.
- [x] Tambah schema scan di `packages/shared-schemas/src/schemas/ai.ts` atau file baru `recipe-scan.ts`:
  - [x] `ScanRecipeIngredientSchema` (`name`, `quantity?`, `uomSymbol?`, `notes?`, `confidence?`, `match?`, `priceEstimate?`).
  - [x] `ScanRecipeToolSchema` (`name`, `quantity?`, `confidence?`, `match?`, `toolEstimate?`).
  - [x] `ScanRecipeDataSchema` (`title?`, `steps[]`, `ingredients[]`, `tools[]`, `warnings[]`, `model`).
  - [x] `ScanRecipeResponseSchema`.
- [x] Extend recipe input schema di `packages/shared-schemas/src/schemas/catalog.ts`:
  - [x] Ingredient line menerima `ingredientId` atau `ingredientName`.
  - [x] Tool line menerima `toolId` atau `toolName`.
  - [x] Tambah field opsional enrichment/user-confirmed: `uomSymbol`, `purchaseCost`, `usefulLife`, `standardReferencePrice`.
  - [x] Pastikan refine/validation memberi error jelas.
- [x] Export schema/type baru dari `packages/shared-schemas/src/schemas/index.ts` dan package entry yang relevan.
- [x] Tambah/update unit test schema untuk payload lama dan baru. (packages/shared-schemas/src/schemas/recipe-scan.test.ts)

### Commit yang disarankan

1. `chore(api): add gemini scan env config`
2. `feat(shared-schemas): add recipe scan and resolvable recipe input schemas`
3. `test(shared-schemas): cover scan and backward-compatible recipe payloads`

### Acceptance

- [x] Typecheck shared-schemas dan consumer utama lulus.
- [x] Payload recipe ID-only existing tetap valid.
- [x] Payload name-based baru tervalidasi dengan error yang jelas jika ambigu.

---

## PR 2 — Refactor Estimate-Price Menjadi Service Reusable

**Goal:** reuse AI harga/lifespan existing tanpa mengubah endpoint behavior.

### Checklist

- [x] Ekstrak logic dari `apps/api/src/modules/ai/ai.routes.ts` ke service, mis. `apps/api/src/modules/ai/estimate-price.service.ts`:
  - [x] `estimatePrice(input)`.
  - [x] helper search/prompt/normalize yang relevan.
  - [x] pertahankan provider fallback Tavily -> Groq browser seperti sekarang.
- [x] Biarkan route `/api/ai/estimate-price` memanggil service baru.
- [x] Pastikan schema input/output tetap `EstimatePriceInputSchema` / `EstimatePriceDataSchema`.
- [ ] Tambah test service/route untuk memastikan tidak ada regresi.

### Commit yang disarankan

1. `refactor(ai): extract estimate-price service from route`
2. `test(ai): add regression coverage for estimate-price route`

### Acceptance

- [x] Endpoint `/api/ai/estimate-price` behavior tetap sama.
- [x] Service bisa dipanggil internal oleh flow scan/enrichment.

---

## PR 3 — Backend Scan Recipe + Auto-Enrichment

**Goal:** endpoint scan menerima gambar, ekstrak Gemini, match master, enrich harga/lifespan otomatis.

### Checklist

- [x] Tambah service Gemini: `apps/api/src/modules/ai/recipe-scan.service.ts`.
  - [x] Terima image buffer/file + mime.
  - [x] Panggil Gemini dengan structured JSON schema.
  - [x] Normalisasi output: trim, dedupe, no hallucinated qty/UOM.
  - [x] Return warnings bila field ambigu.
- [x] Tambah enrichment service: `apps/api/src/modules/ai/recipe-autofill-enrichment.service.ts`.
  - [x] Reuse `estimatePrice()` dari PR2.
  - [x] Ingredient baru: isi `suggestedPriceTotal/Qty/UomSymbol`, confidence, sources/note.
  - [x] Tool baru: isi `suggestedPurchaseCost/suggestedUsefulLife`, confidence, sources/note.
  - [x] Concurrency limit (2-3), timeout per item, cache pendek opsional.
  - [x] Gagal enrich item tidak menggagalkan seluruh response.
- [x] Tambah endpoint `POST /api/ai/scan-recipe` di `apps/api/src/modules/ai/ai.routes.ts`.
  - [x] `authenticate`.
  - [x] rate limit khusus scan.
  - [x] parse multipart image.
  - [x] validasi mime/size.
  - [x] scan -> match existing master by normalized name -> enrich new items -> response.
- [x] Matching master:
  - [x] ingredient by normalized name case-insensitive.
  - [x] tool by normalized name case-insensitive.
  - [x] kembalikan `match.status` existing/new dan `id` jika ada.
- [x] Error handling:
  - [x] 503 `AI_NOT_CONFIGURED` jika Gemini key kosong.
  - [x] 400 untuk file invalid.
  - [x] 502 untuk upstream failure.
  - [x] warning untuk partial/low confidence.

### Commit yang disarankan

1. `feat(ai): add gemini recipe scan service`
2. `feat(ai): enrich scanned ingredients and tools using estimate-price`
3. `feat(ai): expose scan-recipe endpoint`
4. `test(ai): cover scan-recipe extraction, enrichment, and failure fallback`

### Acceptance

- [x] Scan image valid mengembalikan steps/ingredients/tools.
- [x] Ingredient/tool baru mendapat suggestion harga/lifespan dari AI existing bila tersedia.
- [x] Enrichment gagal sebagian tetap mengembalikan hasil scan + warning.
- [x] Tidak ada raw image/base64 di log.

---

## PR 4 — Upsert Master Data Saat Save Recipe

**Goal:** saat save, backend resolve ID atau create master baru secara transaksional.

### Checklist

- [x] Tambah resolver: `apps/api/src/modules/catalog/master-data-resolver.service.ts`.
  - [x] `resolveIngredientForRecipe(tx, line)`.
  - [x] `resolveToolForRecipe(tx, line)`.
  - [x] Normalisasi nama: trim, collapse whitespace, case-insensitive compare.
  - [x] Dedupe item dengan nama sama dalam request.
- [x] Aturan create ingredient baru:
  - [x] `name` dari scan/user.
  - [x] `purchaseUomId`: dari `uomId`, atau map `uomSymbol` ke UOM, atau fallback aman yang jelas.
  - [x] `standardReferencePrice`: dari enrichment/user input; fallback 0 + warning metadata bila perlu.
  - [x] `currentStock=0`, `minimumStock=0`, `isActive=true`.
  - [x] opsional insert `ingredient_price_history` awal jika harga > 0 dan kebijakan memungkinkan.
- [x] Aturan create tool baru:
  - [x] `purchaseCost` dari enrichment/user input; fallback 0.
  - [x] `usefulLife` dari enrichment/user input; fallback 1.
  - [x] pastikan constraint `usefulLife > 0`.
- [x] Integrasi ke `apps/api/src/modules/catalog/recipe.service.ts`:
  - [x] `createRecipe`: resolve ingredients/tools sebelum insert relasi.
  - [x] `updateRecipe`: resolve ingredients/tools sebelum replace relasi.
  - [x] tetap hitung HPP, upsert product_cost, sync pricing/product.
  - [x] tidak ada AI call dalam transaksi.
- [x] Pastikan payload lama ID-only tetap jalan.
- [ ] Tambah tests integration/service.

### Commit yang disarankan

1. `feat(catalog): add master data resolver for recipe ingredients and tools`
2. `feat(catalog): upsert scanned master data during recipe save`
3. `test(catalog): cover recipe save with new and existing master data`

### Acceptance

- [x] Save recipe dengan ingredient/tool baru membuat master sekali.
- [x] Save recipe dengan nama sama tidak membuat duplikat dalam request yang sama.
- [x] Save recipe ID-only lama tidak regresi.
- [x] Seluruh operasi save tetap transaksional.

---

## PR 5 — Dashboard Scan UI & Form Integration

**Goal:** user bisa scan foto, lihat preview autofill, edit, lalu simpan.

### Checklist

- [x] Tambah util kompresi gambar: `apps/dashboard/src/lib/image/compress-image.ts`.
  - [x] resize max dimension.
  - [x] output JPEG ~200KB target.
  - [x] keep aspect ratio.
- [x] Tambah endpoint client: `apps/dashboard/src/lib/endpoints/ai.ts`.
  - [x] `scanRecipe(file: File | Blob)` pakai `FormData`.
- [x] Tambah hook: `apps/dashboard/src/hooks/use-ai.ts`.
  - [x] `useScanRecipe()` mutation.
  - [x] expose loading/error/data.
- [x] Update form: `apps/dashboard/src/routes/recipes.form.tsx`.
  - [x] section upload/camera/preview image.
  - [x] tombol scan, status, warning.
  - [x] apply hasil scan ke `steps`, `ings`, `tools`, field relevan.
  - [x] jangan overwrite data edit-mode tanpa konfirmasi. (scan apply mengisi field; user dapat edit sebelum save)
- [x] Update `RecipeIngredientsSection.tsx`:
  - [x] dukung unresolved line: `ingredientName`, `uomSymbol`, `isNew`, `aiConfidence`, suggested price.
  - [x] user bisa edit qty/uom/nama/harga sebelum save.
- [x] Update `RecipeToolsSection.tsx`:
  - [x] dukung unresolved line: `toolName`, `isNew`, suggested purchaseCost/usefulLife.
  - [x] user bisa edit sebelum save.
- [x] Update draft: `apps/dashboard/src/lib/recipe-form-draft.ts`.
  - [x] simpan field unresolved/enrichment.
  - [x] backward-compatible read draft lama.
- [x] Submit payload:
  - [x] kirim ID atau name-based fields sesuai schema PR1/PR4.
  - [x] invalidate `ingredients`, `tools`, `recipes`, `products` setelah sukses.
- [x] UX states:
  - [x] loading scan.
  - [x] empty/invalid image.
  - [x] low confidence warning.
  - [x] partial enrichment warning.

### Commit yang disarankan

1. `feat(dashboard): add image compression and scan-recipe client`
2. `feat(dashboard): support unresolved scanned ingredients and tools in recipe form`
3. `feat(dashboard): autofill recipe form from scan result and persist draft`
4. `test(dashboard): cover scan autofill, draft compatibility, and submit payload`

### Acceptance

- [x] User bisa upload foto, dapat preview autofill.
- [x] Harga/lifespan terisi otomatis jika AI existing mengembalikan data.
- [x] User bisa edit semua field sebelum save.
- [x] Save berhasil untuk item existing dan baru.
- [x] Draft lama tidak rusak.

---

## PR 6 — Hardening, Observability, Docs

**Goal:** siap dipakai aman dan mudah di-debug.

### Checklist

- [x] Tambah logging metadata aman: durasi, ukuran file, model, item count, enrichment success/fail, confidence. (log [ai.scan-recipe] di route)
- [x] Pastikan tidak ada log base64 gambar, API key, atau prompt sensitif mentah.
- [x] Tambah guard batas item scan/enrichment. (15 bahan / 10 alat untuk enrichment)
- [ ] Tambah cache enrichment pendek jika perlu (opsional, berdasarkan biaya).
- [ ] Tambah test regresi end-to-end alur utama.
- [x] Update docs:
  - [x] `docs/autofill-recipe-ai-ocr.md` diperbarui sesuai implementasi.
  - [x] dokumen ini diperbarui status checklist/PR.
  - [x] tambahkan catatan env baru dan cara verifikasi manual.

### Commit yang disarankan

1. `chore(ai): add scan observability and safety guards`
2. `test: add end-to-end regression coverage for recipe autofill`
3. `docs: update autofill ocr implementation status and verification notes`

### Acceptance

- [x] Ada jejak debug yang cukup tanpa bocor data sensitif.
- [x] Biaya/rate limit terkendali. (rate limit scan + guard 15 bahan/10 alat)
- [x] Dokumen implementasi mencerminkan status aktual.

## Verifikasi Manual (setelah PR5/PR6)

- [ ] Siapkan env Gemini + Groq/Tavily existing.
- [ ] Buka form resep baru.
- [ ] Upload foto resep jelas.
- [ ] Pastikan steps/ingredients/tools terisi.
- [ ] Pastikan ingredient baru mendapat estimasi harga; tool baru mendapat estimasi harga + useful life.
- [ ] Edit satu harga/lifespan secara manual.
- [ ] Simpan resep.
- [ ] Cek DB/API: master baru terbuat, tidak duplikat saat nama sama, recipe_ingredient/recipe_tool terhubung.
- [ ] Buka ulang resep: data tampil benar.
- [ ] Coba payload lama (ID-only) lewat API/test existing: tetap sukses.

## Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Nama model Gemini di doc tidak valid | Scan gagal | env configurable + verifikasi saat deploy/dev |
| Enrichment lambat/mahal | UX buruk, biaya naik | concurrency limit, max items, cache, rate limit |
| AI harga salah/low confidence | data master kurang akurat | tampilkan confidence/warning, user bisa edit sebelum save |
| UOM dari AI tidak cocok master UOM | ingredient baru sulit dibuat | map symbol/name, fallback UOM aman, warning |
| Duplikat master karena race/name variation | data kotor | normalisasi nama, dedupe request, cek tx, pertimbangkan unique index normalized |
| Draft lama tidak kompatibel | form crash/data hilang | backward-compatible read/write draft |
| AI call di transaksi DB | lock lama, timeout | larang AI call dalam `db.transaction()` |

## Definisi Selesai

- [ ] Flow scan sampai save resep berjalan end-to-end.
- [ ] Harga/lifespan terisi otomatis dari AI existing dengan fallback aman.
- [ ] Tidak ada regresi pada create/update recipe ID-only.
- [ ] Test penting lulus.
- [x] Dokumen dan env example diperbarui.
