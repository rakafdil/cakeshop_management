# DevSecOps & Zero-Cost Cloud Deployment Guide

> **Target Architecture**:  
> - **Frontend**: Next.js 15 on **Vercel** (Hobby Free Tier)  
> - **Backend API**: Hono (TypeScript) on **Cloudflare Workers** (Free Tier: 100,000 req/day) or Vercel Serverless  
> - **Database**: **Neon Serverless PostgreSQL** (Free Tier: 0.5GB, pooled connection over WebSockets)  
> - **CI/CD & Security**: **GitHub Actions** (2,000 free runner minutes/month) with SAST & Secret Scanning  
> **Total Monthly Cost**: **$0.00 / month**

---

## 1. DevSecOps Architecture & Pipeline

DevSecOps ensures code quality, dependency health, and vulnerability scanning are automated on every commit and pull request.

```mermaid
flowchart LR
    A["Git Push"] --> B["GitHub Actions CI"]
    B --> C["Lint & Format (Biome)"]
    B --> D["TypeScript Typecheck"]
    B --> E["Security SAST & Secrets (Gitleaks / Semgrep)"]
    B --> F["Bun Audit (Dependencies)"]
    B --> G["Unit & SRS Tests (Bun Test)"]
    C & D & E & F & G --> H{"All Green?"}
    H -->|Yes| I["Auto-Deploy to Vercel & Cloudflare"]
    H -->|No| J["Block Merge & Alert Developer"]
```

---

## 2. GitHub Actions CI/CD Configuration

Create `.github/workflows/ci.yml` in your repository root:

```yaml
name: DevSecOps CI Pipeline

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

jobs:
  validate-and-test:
    name: Code Quality & Security Audit
    runs-on: ubuntu-latest

    steps:
      - name: Checkout Code
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Setup Bun Runtime
        uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.3.14

      - name: Install Dependencies
        run: bun install --frozen-lockfile

      - name: 1. Biome Lint & Format Check
        run: bun run lint

      - name: 2. TypeScript Static Typecheck
        run: bun run typecheck

      - name: 3. Dependency Security Audit
        run: bun audit

      - name: 4. Secret Leak Detection (Gitleaks)
        uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

      - name: 5. Run Database Migrations (Neon)
        run: bun run db:migrate
        env:
          API_DATABASE_URL_DIRECT: ${{ secrets.API_DATABASE_URL_DIRECT }}
          DATABASE_URL_UNPOOLED: ${{ secrets.DATABASE_URL_UNPOOLED }}

      - name: 6. Run Unit & Integration Tests (SRS Verification)
        run: bun run test
        env:
          API_DATABASE_URL: ${{ secrets.API_DATABASE_URL }}
          API_DATABASE_URL_DIRECT: ${{ secrets.API_DATABASE_URL_DIRECT }}
          JWT_SECRET: test-super-secret-key-that-is-at-least-32-chars-long
          COOKIE_SECRET: test-cookie-secret-that-is-at-least-32-chars
```

---

## 3. OWASP Top 10 Mitigation Matrix for Cakeshop

| OWASP Vulnerability | Risk in Cakeshop System | Mitigation Implemented |
| --- | --- | --- |
| **A01: Broken Access Control** | Temporary Staff accessing admin financial reports or editing recipes. | Role-Based Access Control (RBAC) middleware (`authenticate('admin')`) tested in `nfr-security.test.ts`. |
| **A02: Cryptographic Failures** | Public tracking tokens guessed by attackers; passwords leaked. | Argon2id password hashing; 24-byte cryptographically secure tracking tokens ($2^{192}$ entropy). |
| **A03: Injection (SQL / XSS)** | Malicious SQL inputs in order forms or price updates. | Drizzle ORM parameterized queries (zero string concatenation); Zod schema boundary validation (`zValid`). |
| **A04: Insecure Design** | Negative inventory balances when concurrent orders occur. | PostgreSQL ACID transactions with pessimistic row locks (`SELECT ... FOR UPDATE`). |
| **A05: Security Misconfiguration** | Missing security headers; CORS open to wildcard `*`. | Strict CORS origin allowlist with credentials; Content-Security-Policy; `X-Content-Type-Options: nosniff`. |
| **A06: Vulnerable Dependencies** | Outdated or compromised npm packages. | `bun audit` enforced on every PR in CI; Dependabot alerts enabled. |
| **A07: Identification & Auth** | Session hijacking; infinite session duration. | `httpOnly`, `Secure`, `SameSite=Lax` cookies; 30-minute idle timeout; server-side session revocation on logout. |
| **A08: Software & Data Integrity** | CSRF attacks modifying orders on behalf of an authenticated admin. | Double-submit CSRF token requirement (`x-csrf-token` header) on all state-changing endpoints. |
| **A09: Logging & Monitoring** | Silent auth brute-force attempts. | Structured error envelope `{ error: { code, message } }`; audit logging of failed auth attempts. |
| **A10: SSRF** | Fetching external cake reference photos from user-submitted URLs. | Strict URL allowlist / parsing via URL constructor; disallowing localhost and internal private IP ranges (RFC 1918). |

---

## 4. Free Production Deployment Walkthrough

### Step 1: Provision Free Database (Neon PostgreSQL)
1. Sign up at [neon.tech](https://neon.tech) (Free Tier: 0.5 GB storage, serverless compute).
2. Create project `cakeshop-production`.
3. Copy the pooled and direct connection strings for `cakeshop_api` and `cakeshop_web`:
   `postgresql://neondb_owner:PASSWORD@ep-xyz-pooler.us-east-2.aws.neon.tech/cakeshop_api?sslmode=require`
4. Set `API_DATABASE_URL` (pooled) and `API_DATABASE_URL_DIRECT` (direct) for `apps/api`, and `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) for `apps/web`.
5. Apply migrations (and optional initial seed) to Neon using direct/unpooled URLs:
   ```bash
   # Apply all migrations (API + Web)
   bun run db:migrate

   # Or run individually against target Neon branch (dev/prod):
   API_DATABASE_URL_DIRECT="<neon-direct-cakeshop_api>" bun --filter @bakery/database db:migrate
   DATABASE_URL_UNPOOLED="<neon-direct-cakeshop_web>" bun --filter @bakery/web db:migrate

   # Initial seed for API (admin user & default UOMs):
   API_DATABASE_URL="<neon-pooled-cakeshop_api>" API_DATABASE_URL_DIRECT="<neon-direct-cakeshop_api>" bun --filter @bakery/api seed
   ```

---

### Step 2: Deploy Backend API to Cloudflare Workers (or Vercel)

Hono is built natively for edge runtimes.

#### Option A: Cloudflare Workers (Recommended for Edge Speed)
1. Config is already defined in `apps/api/wrangler.jsonc` (`compatibility_flags: ["nodejs_compat"]`, `main: "src/index.ts"`).
2. Set your production secrets in Cloudflare (from `apps/api/`):
   ```bash
   bunx wrangler secret put API_DATABASE_URL
   bunx wrangler secret put JWT_SECRET
   bunx wrangler secret put AWS_REGION
   bunx wrangler secret put AWS_ENDPOINT_URL_S3
   bunx wrangler secret put AWS_ACCESS_KEY_ID
   bunx wrangler secret put AWS_SECRET_ACCESS_KEY
   bunx wrangler secret put S3_BUCKET_NAME
   bunx wrangler secret put S3_PUBLIC_BASE_URL
   ```
   Update `CORS_ORIGIN` in `apps/api/wrangler.jsonc` (or via `wrangler secret put CORS_ORIGIN`) to match your deployed dashboard URL.
   *(Note: `API_DATABASE_URL_DIRECT` is only needed for CI/local migrations & seeding, not at Worker runtime. S3 secrets are required for product image upload.)*
3. Deploy with one command:
   ```bash
   bun --filter @bakery/api deploy
   ```
   *Result: Instant global edge API at `https://cakeshop-api.<your-subdomain>.workers.dev`.*

---

### Step 3: Deploy Dashboard (`apps/dashboard`, TanStack Start) to Cloudflare Workers
1. `apps/dashboard` uses Vite + TanStack Start + Nitro (`preset: "cloudflare-module"`) in `apps/dashboard/vite.config.ts`.
2. Config is defined in `apps/dashboard/wrangler.jsonc` (`.output/server/index.mjs` + `.output/public` assets).
3. Set `VITE_API_URL` during build (e.g., in CI or `.env.production`):
   ```bash
   VITE_API_URL="https://cakeshop-api.<your-subdomain>.workers.dev" bun --filter @bakery/dashboard deploy
   ```
   *Result: Dashboard UI deployed on Cloudflare Workers at `https://cakeshop-dashboard.<your-subdomain>.workers.dev`.*

---

### Step 4: Deploy Public Catalog (`apps/web`, Next.js) to Vercel (Recommended for Monorepo)
1. Sign up at [vercel.com](https://vercel.com) (Hobby Free Tier) and import your GitHub repository.
2. Configure the project settings:
   - **Framework Preset**: Next.js
   - **Root Directory**: `apps/web`
   - `apps/web/vercel.json` is already configured for this Bun + Turborepo monorepo (`installCommand` & `buildCommand` run from repo root).
3. Add Environment Variables:
   - `DATABASE_URL` (Neon pooled URL for `cakeshop_web`)
   - `AWS_REGION`, `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (S3-compatible media storage)
   - `NEXT_PUBLIC_API_URL`: `https://cakeshop-api.<your-subdomain>.workers.dev` (if used by client components)
4. Click **Deploy**.
   *Result: Public catalog with zero-config Next.js 16 + React Compiler + `sharp` image optimization.*

---

### Step 5: Automated CI/CD with GitHub Actions

Two workflows are configured in `.github/workflows/`:
- **`.github/workflows/ci.yml`**: Runs on `push` and `pull_request` to `main` (`bun run lint`, `bun run typecheck`, `bun run test`, and `bun --filter @bakery/dashboard build`).
- **`.github/workflows/deploy.yml`**: Runs on `push` to `main` or manual `workflow_dispatch`:
  1. `migrate`: Runs `bun --filter @bakery/database db:migrate` and `bun --filter @bakery/web db:migrate` against Neon production.
  2. `deploy-api`: Deploys `apps/api` to Cloudflare Workers and syncs `API_DATABASE_URL` and `JWT_SECRET`.
  3. `deploy-dashboard`: Builds `apps/dashboard` with `VITE_API_URL` and deploys to Cloudflare Workers.
  4. `deploy-web`: Pulls env, builds, and deploys `apps/web` to Vercel (`--prod`).

Configure the following in **GitHub → Settings → Secrets and variables → Actions**:

| Type | Name | Description |
| --- | --- | --- |
| **Secret** | `API_DATABASE_URL` | Neon production **pooled** URL for `cakeshop_api` |
| **Secret** | `API_DATABASE_URL_DIRECT` | Neon production **direct** URL for `cakeshop_api` migrations |
| **Secret** | `DATABASE_URL_UNPOOLED` | Neon production **direct** URL for `cakeshop_web` migrations |
| **Secret** | `JWT_SECRET` | Production JWT signing secret (min. 16 chars) |
| **Secret** | `AWS_REGION` | Region for S3-compatible product image storage |
| **Secret** | `AWS_ENDPOINT_URL_S3` | Endpoint for S3-compatible product image storage |
| **Secret** | `AWS_ACCESS_KEY_ID` | Access key for S3-compatible product image storage |
| **Secret** | `AWS_SECRET_ACCESS_KEY` | Secret key for S3-compatible product image storage |
| **Secret** | `S3_BUCKET_NAME` | Bucket name for product images (e.g. `katalog`) |
| **Secret** | `S3_PUBLIC_BASE_URL` | Public S3-compatible URL base; API adds `/<bucket>/<key>` unless the base already ends in the bucket name. Never use the private S3 API endpoint. Leave empty to serve images through the API proxy. |
| **Secret** | `CLOUDFLARE_API_TOKEN` | Cloudflare API token with Workers edit permissions |
| **Secret** | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| **Secret** | `VERCEL_TOKEN` | Vercel personal/team access token |
| **Secret** | `VERCEL_ORG_ID` | Vercel organization/team ID |
| **Secret** | `VERCEL_PROJECT_ID` | Vercel project ID for `apps/web` |
| **Secret** | `VITE_API_URL` | Deployed API Worker URL embedded in the dashboard build (e.g. `https://cakeshop-api.<subdomain>.workers.dev`) |

The dashboard uses the API upload response as the canonical image URL; it does not need a separate `VITE_STORAGE_PUBLIC_URL`. The API Worker secrets above control the public bucket URL in all environments.

Also ensure `DATABASE_URL` and `AWS_*` storage variables for `apps/web` are configured in the Vercel project environment settings.

For the production upload incident timeline, verified behavior, and unresolved 403 follow-up, see [production-incident-2026-11-30-upload-api.md](./production-incident-2026-11-30-upload-api.md).

---

## 5. Interview Talking Points on Deployment & Architecture

When asked in interviews: *"Tell me about your deployment and infrastructure decisions:"*

1. **Why Edge Runtime (Hono on Cloudflare) over Traditional Node.js?**
   > *"I chose Hono compiled to Cloudflare Workers because bakery operations require fast mobile response times for customers tracking cakes on 4G networks. Edge isolates provide instant cold starts (<5ms) compared to containerized Node.js (500ms–2s), while keeping operating costs at exactly $0."*

2. **How do you handle PostgreSQL connections in serverless environments?**
   > *"Serverless edge functions can spawn hundreds of ephemeral instances, which risks exhausting standard PostgreSQL connection limits. I used Neon's connection pooler over WebSockets (PgBouncer architecture), allowing multiplexed database access without saturating database connection slots."*

3. **What is your DevSecOps posture?**
   > *"Every PR runs an automated GitHub Actions pipeline performing static linting with Biome, TypeScript compile-time verification, secret detection with Gitleaks, dependency vulnerability checks with `bun audit`, and SRS acceptance criteria tests with Bun test before any code reaches production."*
