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

## Isolated frontend review

From the repository root, set `V2_REVIEW_DATABASE_URL` to a disposable loopback
PostgreSQL URL and run `node.exe V2/apps/backend-v2/scripts/review-workflows.js`.
The script rejects non-loopback hosts, creates its own schema with all migrations,
and starts the real API on 127.0.0.1:5006 using an injected no-network test adapter.
It never registers that driver in production. Review accounts are
`admin@review.invalid` and `customer@review.invalid`, with disposable password
`Review-only-2026!`. Do not reuse these credentials anywhere else.

For each Angular app, set `V2_REVIEW_API_URL=http://127.0.0.1:5006` and serve with
`--proxy-config C:/angular/etiquetas/V2/scripts/proxy.local.cjs` on separate free
loopback ports (review used 4206/4207). Without the variable the proxy still uses
5004. Stop the review API with Ctrl+C to close clients and drop its own schema.
The worker loops in this harness exercise services, not production scheduling.

## User manual updates

`update_user_manuals.py` uses python-docx (validated with 1.2.0) to replace reviewed
chapters in both existing V2 Word manuals. Run with the Python environment that
has that package installed. Previous documents are backed up outside the repository;
updated documents are reopened and checked before replacing their destinations.
