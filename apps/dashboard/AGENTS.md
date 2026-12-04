# Dashboard AGENTS

## Stack
- React 19 + Vite + TanStack Router/Start + TanStack Query.
- UI: Tailwind CSS v4, Radix/shadcn-style components, lucide-react, sonner.
- Shared contracts/types: `@bakery/shared-schemas` (workspace package).

## Data & API
- **Real API client**: `src/lib/api.ts` (axios, `VITE_API_URL`/dev default `http://localhost:4000/api`, cookie auth + CSRF handling, 401 -> `/login`).
- **Endpoint modules**: `src/lib/endpoints/*`; **hooks**: `src/hooks/*` use React Query for server state.
- **Legacy/local store still exists**: `src/lib/db/*` contains a localStorage-backed dummy store and pure logic/tests used by several existing routes/components. Do not assume all modules are API-backed yet.
- For new features, prefer the real API + shared schemas pattern; avoid extending `src/lib/db/*` unless working inside an existing legacy module.

## Auth & Shell
- `AppShell` gates authenticated pages and handles admin-only screens.
- Auth uses backend session/cookies/CSRF through the API client; keep auth/error handling consistent with `src/lib/api.ts`.

## Conventions
- Keep business rules/validation aligned with `packages/shared-schemas` and backend behavior.
- Prefer small, typed hooks/endpoints over ad-hoc fetches in components.
- When touching recipe/HPP flows, check `src/lib/recipe-hpp.ts`, `src/lib/recipe-form-draft.ts`, and related tests before changing behavior.
- Run relevant checks from `apps/dashboard` (`bun x tsc --noEmit`, targeted `vitest`/tests) after changes.