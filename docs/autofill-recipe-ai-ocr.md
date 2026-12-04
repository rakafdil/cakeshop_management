# Flow OCR & AI Autofill Resep (Implemented)

## Ringkasan Flow

```text
[Kamera/Galeri User]
       ↓ (Foto asli)
[Browser: Resize & Compress via <canvas>]
       ↓ (JPEG ~<=200KB, FormData)
[Backend: POST /api/ai/scan-recipe]
       ↓ (Gemini structured JSON)
[Backend: Match master by normalized name]
       ↓ (Ingredient/tool existing/new)
[Backend: Auto-enrichment harga/lifespan]
       ↓ (Reuse estimate-price service: Tavily/Groq)
[Frontend: Preview autofill + warning + edit manual]
       ↓ (User review)
[Backend Save Recipe: Resolve/Upsert master by name]
       ↓ (Dalam DB transaction)
[Simpan Recipe + RecipeIngredient + RecipeTool + HPP/Pricing sync]
```

## Perilaku Utama

1. **Kompresi client-side**: `apps/dashboard/src/lib/image/compress-image.ts` resize/compress sebelum upload.
2. **Scan Gemini configurable**: env `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_SCAN_MAX_FILE_BYTES`, `AI_SCAN_TIMEOUT_MS`.
3. **Auto-enrichment AI existing**: scan memanggil service `estimatePrice()` (reuse Groq/Tavily flow) untuk item baru; kegagalan per-item menjadi warning/fallback, tidak menggagalkan scan.
4. **Preview dulu, baru save**: hasil scan mengisi form; user dapat edit qty/UOM/nama/harga/lifespan sebelum simpan.
5. **Save transaksional**: `recipe.service.ts` resolve name-based ingredient/tool dalam `db.transaction()`; tidak ada call AI eksternal di transaksi.
6. **Backward-compatible**: payload recipe ID-only lama tetap valid; draft form lama tetap terbaca.

## Endpoint

- `POST /api/ai/scan-recipe` - multipart `image`/`file`, auth + rate limit, return steps/ingredients/tools/match/priceEstimate/warnings.
- `POST /api/ai/estimate-price` - tetap ada, logic diekstrak ke `estimate-price.service.ts`.

## Catatan

- Model Gemini default: `gemini-2.0-flash-lite` (verifikasi ketersediaan model di environment target).
- Item baru ingredient: jika harga estimasi > 0, API membuat `ingredient_price_history` awal dengan `priceType=ESTIMATED`.
- Dedupe saat save: normalisasi nama case-insensitive + lookup dalam transaksi; request yang sama tidak membuat duplikat dari nama yang sama.
