# PIM Conformance Check
**Scope:** `docs/srs.md` — FR-PIM-01 through FR-PIM-08 vs. API Implementation

## 1. Overall Verdict

The API does not yet fully conform to the updated PIM requirements.

| Status | Functional Requirements |
|---|---|
| ✅ Met | FR-PIM-06, FR-PIM-08 |
| ⚠️ Partial | FR-PIM-03, FR-PIM-05, FR-PIM-07 |
| ❌ Missing | FR-PIM-01, FR-PIM-02, FR-PIM-04 |

## 2. Conformance Summary

| FR | Requirement | Status | Evidence |
|---|---|---|---|
| FR-PIM-01 | Standard Reference Price vs. Actual Purchase Price, with timestamps | ❌ Missing | See [FR-PIM-01](#fr-pim-01--no-standard-vs-actual-price-model) |
| FR-PIM-02 | Automatically recalculate baseline recipe cost when standard prices change | ❌ Missing | See [FR-PIM-02](#fr-pim-02--no-baseline-costing) |
| FR-PIM-03 | Recipe repository (ingredients, quantities, steps, tools, photos) | ⚠️ Partial | `catalog.routes.ts:142-150` provides basic CRUD. Child routes at `:250-283` return 501. `recipeChildrenRoutes` is never mounted in `app.ts`. |
| FR-PIM-04 | Role-based cost visibility restrictions for Temporary Staff | ❌ Missing | All routes only authenticate users. Roles are limited to `admin` and `staff` (`auth.ts:9`). No field-level projection exists. |
| FR-PIM-05 | Batch vs. Unit production and batch-size enforcement | ⚠️ Partial | `productionType` enum supports `batch` and `unit` (`enums.ts:5`), but there is no `batchSize` column or order quantity validation/override. |
| FR-PIM-06 | Automatically decrement stock upon confirmed order/production | ✅ Met | `stock.service.ts:48-169`, triggered by `order-status.service.ts:22-23`. Supports idempotency, row locking, and exact recipe quantities. |
| FR-PIM-07 | Low-stock alerts when stock falls below the threshold | ⚠️ Partial | Alert creation works (`stock.service.ts:148-167`), but `GET /api/stock-alerts` and the resolve endpoint are 501 stubs (`routes.ts:16`, `routes.ts:31-34`, `crud.ts:14-17`). |
| FR-PIM-08 | Unit of Measurement (UOM) conversion (g ↔ kg, ml ↔ L) | ✅ Met | Implemented in `stock.service.ts:20-46` using `uom_conversion`. |

## 3. Main Gaps

### FR-PIM-01 — No Standard vs. Actual Price Model

- The `ingredient` table has no `standardReferencePrice` column (`packages/database/src/schema/recipe.ts:49-62`).
- `ingredient_price_history` only stores `price`, `previousPrice`, and `changedAt` (`recipe.ts:64-73`). It does not track `actualPurchasePrice` or discount/voucher information.
- `POST /api/ingredients/:id/price-history` only accepts `{ price }` and inserts a history record. It does not update the ingredient or distinguish between standard and actual purchase prices (`catalog.routes.ts:228-247`, schema at `catalog.ts:162-164`).

**Impact:** The system cannot distinguish standard reference prices from actual purchase prices or maintain the required price history.

### FR-PIM-02 — No Baseline Costing

- The `recipe` table has no `baselineCost` or computed cost column (`recipe.ts:75-90`).
- A repository-wide search for `baseline`, `hpp`, `recipeCost`, and `costPerUnit` returned zero matches.
- Changing an ingredient price cannot trigger any recipe cost recalculation.

**Impact:** Baseline recipe costs cannot be calculated or automatically updated when standard ingredient prices change.

### FR-PIM-03 — Recipe Children Are Not Implemented

- Ingredient, tool, and image sub-routes return 501 (`catalog.routes.ts:250-283`).
- `recipeChildrenRoutes` is not imported or mounted in `app.ts`.
- `isComplete` is currently just a client-set boolean. There is no server-side completeness validation.

**Impact:** The recipe repository only supports basic CRUD and cannot fully manage recipe details or validate recipe completeness.

### FR-PIM-04 — No Cost Visibility Restrictions

- `recipesRoutes` and all catalog routes use `middleware: [authenticate]` only (`catalog.routes.ts:142-160`).
- `requireRole` exists in `auth.ts:88` but is not used for recipe routes.
- The current role definitions only include `admin` and `staff`. There is no `temporary_staff` role.
- No field-level projection or filtering exists to hide cost-related information.

**Note:** Since cost fields do not exist yet, there is currently nothing to hide. However, the required access control model is also absent.

### FR-PIM-05 — No Batch Size Enforcement

- Products have a `productionType` field but no `batchSize` column (`product.ts:32`).
- There is no validation to ensure that production quantities are multiples of the configured batch size.
- No admin override mechanism exists in order intake or order status handling.

**Impact:** The system can distinguish batch and unit production types but cannot enforce their respective production quantity rules.

### FR-PIM-07 — Alerts Are Generated but Inaccessible

- Low-stock alert creation works and records alerts in the database.
- The alert listing endpoint (`GET /api/stock-alerts`) is still a 501 stub.
- The alert resolution endpoint is also a 501 stub.
- The dashboard summary endpoint remains unimplemented.

**Impact:** Alerts are successfully stored in the database but cannot be retrieved, displayed, or resolved by Admin through the API.

## 4. Additional Issue: Stale Test Coverage

`apps/api/src/tests/module-a-pim.test.ts` is outdated.

The test suite still expects 501 responses for:

- `/api/recipes`
- `/api/ingredients/.../price-history`

However, these endpoints now return actual responses through `autoCrud` and custom handlers.

**Impact:**
- Tests may fail because their expected responses no longer match the implementation.
- Alternatively, outdated assertions may provide false confidence about the API's current behavior.

**Recommendation:** Update the test suite to reflect the current API implementation and add coverage for the actual business requirements rather than relying on legacy 501 assertions.

## 5. Recommended Implementation Priority

| Priority | Requirement | Recommended Action |
|---|---|---|
| P0 | FR-PIM-01 | Implement standard reference price and actual purchase price models. |
| P0 | FR-PIM-02 | Implement baseline recipe costing and automatic recalculation. |
| P0 | FR-PIM-04 | Introduce role-based and field-level cost visibility restrictions. |
| P1 | FR-PIM-03 | Implement recipe child resources and server-side completeness validation. |
| P1 | FR-PIM-05 | Add batch size configuration, quantity validation, and admin override. |
| P1 | FR-PIM-07 | Implement alert listing, resolution, and dashboard summary endpoints. |
| P1 | Testing | Update stale PIM tests and add requirement-based test coverage. |

## 6. Conclusion

The current API already provides a functional foundation for stock management, including automatic stock deduction and UOM conversion.

However, several critical PIM capabilities remain incomplete, particularly price management, baseline recipe costing, role-based cost visibility, and recipe management.

The most important next step is to implement FR-PIM-01, FR-PIM-02, and FR-PIM-04, as these establish the foundation for accurate recipe costing and controlled access to financial information. The remaining partial requirements should then be completed to achieve full conformance with the updated SRS.