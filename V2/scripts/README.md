# scripts

Operational scripts for V2.

## Planned scripts
- Clean database bootstrap for `fast-price`.
- Apply versioned V2 schema migrations.
- Seed the certified provider catalog with ZKONG defaults, capabilities, and config schema; never seed credentials.
- Seed development-only demo companies, connections, products, and labels only in explicitly non-production environments.
- Validate a fresh installation, provider registry, adapter health, and tenant isolation.

## No V1 data migration
V1 contains test data only. Do not create ETL, backfill, ID conversion, reconciliation, dual-write, or cutover scripts for V1 records. V1 code and API behavior may be inspected as implementation reference, but V2 business data starts empty.
