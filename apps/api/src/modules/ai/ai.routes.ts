import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import { zValid } from "../../lib/validators";
import { authenticate, type AppEnv } from "../../middleware/auth";
import { rateLimit } from "../../middleware/rate-limit";
import { EstimatePriceInputSchema, type EstimatePriceInput } from "@bakery/shared-schemas";
import { estimatePrice } from "./estimate-price.service";
import { scanRecipeFromImage } from "./recipe-scan.service";

export const aiRoutes = new Hono<AppEnv>();
aiRoutes.use("*", authenticate);
aiRoutes.use("*", rateLimit({ max: 10, windowMs: 15 * 60_000 }));

aiRoutes.post("/estimate-price", zValid("json", EstimatePriceInputSchema), async (c) => {
  const input = (await c.req.json()) as EstimatePriceInput;
  try {
    const data = await estimatePrice(input);
    return c.json({ data });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, "AI_ESTIMATE_FAILED", err instanceof Error ? err.message : "Estimasi harga gagal");
  }
});

aiRoutes.post("/scan-recipe", rateLimit({ max: 5, windowMs: 15 * 60_000 }), async (c) => {
  try {
    const form = await c.req.formData();
    const file = form.get("image") ?? form.get("file");
    if (!(file instanceof File)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Field image/file wajib diisi dengan file gambar.");
    }
    const started = Date.now();
    const data = await scanRecipeFromImage(file);
    console.info("[ai.scan-recipe]", {
      durationMs: Date.now() - started,
      bytes: file.size,
      mime: file.type,
      ingredients: data.ingredients.length,
      tools: data.tools.length,
      steps: data.steps.length,
      warnings: data.warnings.length,
      model: data.model,
    });
    return c.json({ data });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, "AI_SCAN_FAILED", err instanceof Error ? err.message : "Gagal scan resep");
  }
});
