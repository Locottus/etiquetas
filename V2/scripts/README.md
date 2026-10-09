# scripts

Operational scripts for V2.

## Available database commands

From `apps/backend-v2` with Node.js 24, `npm run db:check` loads `V2/.env` and checks database connectivity without writes. `npm run db:init` creates the current schema and provider catalog in an empty dedicated `V2_DB_SCHEMA`, with no demo data. It refuses existing non-empty schemas; reviewed versioned migrations remain necessary for upgrades.

## Planned scripts
- Clean database bootstrap for `fast-price`.
- Apply versioned V2 schema migrations.
- Seed the certified provider catalog with ZKONG defaults, capabilities, and config schema; never seed credentials.
- Seed development-only demo companies, connections, products, and labels only in explicitly non-production environments.
- Validate a fresh installation, provider registry, adapter health, and tenant isolation.
- Apply `infrastructure/db/seeds/002_zkong2_simulator.sql` and `003_multi_provider_demo.sql` only when `V2_DEMO_MODE=true` in a local environment.

## No V1 data migration
V1 contains test data only. Do not create ETL, backfill, ID conversion, reconciliation, dual-write, or cutover scripts for V1 records. V1 code and API behavior may be inspected as implementation reference, but V2 business data starts empty.
