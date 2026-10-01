# V2 Smoke Test and Handoff

Date: 2026-09-30

## What Changed

- Admin V2 login now uses the Customer shelf images as a 10-second background slideshow. The small detail image and caption remain fixed; reduced-motion preferences disable rotation. Assets are served from Admin's own `public/` directory.
- Admin V2 auth rejects Customer-role sessions. Customer V2 accepts a company-less `platform_admin` session for support mode; a company must be selected before Customer data or operations are available.
- Admin Customer support requests carry an explicit active `companyId`. Normal Customer requests continue to use the company in the JWT; attempts to override it are rejected.
- Added `platform_admin_customer_access_logs` and migration `004_platform_admin_customer_access_audit.sql`. Admin-scoped Customer workspace reads, bindings and unbinds record actor, company, request and response status.
- Support mode is mounted only when `V2_DEMO_MODE=true`; keep it disabled outside local simulator environments.

## Smoke Results

- Backend tests: 14/14 passed.
- Admin frontend tests: 4/4 passed.
- Customer frontend tests: 6/6 passed.
- Admin and Customer production builds passed; Customer build finished without a style-budget warning.
- HTTP: Admin frontend 200, Customer frontend 200, backend `/api/v2/health` 200, backend `/api/v2/ready` 200.
- Admin login returned 200 with `platform_admin`; all six navigation views rendered. Routing at 390 px had no horizontal overflow.
- Admin login slideshow changed from `shelf1.jpeg` to `shelf2.jpeg` after 10 seconds; the detail image stayed fixed. No caption/detail overlap at 390 or 1440 px.
- Admin login in Customer returned 200. Selecting the active demo company loaded 7 products, 7 labels and 2 connections. A test ZKONG binding and unbind both returned 200; cleanup restored the original 2 active bindings.
- Admin workspace view, binding and unbind were present in the audit table with HTTP 200. Customer company override returned 403 in backend tests; Admin without a selected company returned 400.
- Customer login and company-scoped workspace returned 200 using the configured local demo account.
- Customer support selector at 390 px had no document overflow (375 px client/scroll width).
- VS Code diagnostics and `git diff --check` passed for the reviewed files.

## Runtime and Data

- Local URLs: Admin `http://127.0.0.1:4202/`, Customer `http://127.0.0.1:4203/`, API `http://127.0.0.1:5002/`.
- Docker services `esl-v2-backend` and `fast-price-v2-db` were healthy.
- Local DB after cleanup: 3 app users, 2 platform admins, 2 active bindings.
- Migration `004_platform_admin_customer_access_audit.sql` was applied to the local V2 database after `003_add_v2_authentication.sql`.
- Provider operations used local simulators. No physical ESL provider or phone camera was exercised.
- No passwords, tokens or hashes are recorded in this log.

## Resume

From `C:\angular\etiquetas\V2`:

```powershell
docker compose ps
npm.cmd --prefix .\apps\backend-v2 test
npm.cmd --prefix .\apps\frontend-administrator-v2 test
npm.cmd --prefix .\apps\frontend-customer-v2 test
```

Before enabling Admin support on another V2 demo database, apply migration `infrastructure/db/migrations/004_platform_admin_customer_access_audit.sql` after migration 003. The current support API is local-demo-only; do not enable `V2_DEMO_MODE` in production.
