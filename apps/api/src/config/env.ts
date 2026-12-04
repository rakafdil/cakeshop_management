import { z } from 'zod';

const boolFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default('0.0.0.0'),

  API_DATABASE_URL: z
    .string()
    .refine(
      (v) => v.startsWith('postgres://') || v.startsWith('postgresql://'),
      'API_DATABASE_URL must be a PostgreSQL URL',
    ),

  API_DATABASE_URL_DIRECT: z
    .string()
    .refine(
      (v) => v.startsWith('postgres://') || v.startsWith('postgresql://'),
      'API_DATABASE_URL_DIRECT must be a PostgreSQL URL',
    )
    .optional(),

  // Auth — JWT disimpan di httpOnly cookie
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-in-production'),
  JWT_EXPIRES_IN_DAYS: z.coerce.number().default(7),
  COOKIE_SECURE: boolFromString,
  CORS_ORIGIN: z
    .string()
    .default('http://localhost:3000,http://localhost:8080'),

  // Rate limit
  RATE_LIMIT_MAX: z.coerce.number().default(300),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(60_000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(10),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().default(15 * 60_000),

  // Seed
  SEED_ADMIN_EMAIL: z.string().email().default('admin@cakeshop.local'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('admin1234'),
  SEED_ADMIN_NAME: z.string().default('Admin Cakeshop'),

  // S3-compatible object storage (optional; required for image upload)
  AWS_REGION: z.string().optional(),
  AWS_ENDPOINT_URL_S3: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET_NAME: z.string().default('katalog'),
  S3_PUBLIC_BASE_URL: z.string().optional(),

  // AI price estimation
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default('openai/gpt-oss-20b'),
  TAVILY_API_KEY: z.string().optional(),

  // AI recipe scan/autofill (Gemini)
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash-lite'),
  AI_SCAN_MAX_FILE_BYTES: z.coerce.number().default(5 * 1024 * 1024),
  AI_SCAN_TIMEOUT_MS: z.coerce.number().default(0), // 0 = no timeout
  AI_SCAN_AUTO_ESTIMATE_PRICE: boolFromString, // default false: hindari burn Tavily/Groq per item saat scan
  AI_SCAN_AUTO_ESTIMATE_UOM_CONVERSION: boolFromString, // default false: hindari subrequest burst di Workers
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('[env] Konfigurasi environment tidak valid:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim());