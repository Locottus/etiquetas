# fast-price V2 Database

This folder defines the greenfield data plane for ESL CRM V2.

V2 starts with an empty business dataset. There is no V1 data import, table reuse, backfill, or production cutover. Versioned `migrations/` evolve only the V2 schema between V2 releases and environments.

## External PostgreSQL / RDS
- Configure `V2_DB_SCHEMA=esl_v2` to isolate V2 tables inside an existing database, without reusing its `public` tables.
- From `apps/backend-v2`, run `npm run db:check` for a read-only connection/TLS check and `npm run db:init` to initialize an empty dedicated schema transactionally.
- Initialization uses the current baseline (which already includes migrations 002 and 003), the ZKONG provider catalog seed, and migration 004 for admin access auditing. Do not replay migration 002 on this baseline.
- Initialization inserts no companies, products, labels, or demo customers. The API separately bootstraps the configured platform administrator at startup.
- Initialization refuses non-empty schemas. Review and apply only pending migrations on existing installations.
- `migrations/005_user_password_sessions.sql` adds `app_users.token_version` for JWT session revocation after password changes. Apply it before deploying the user-management endpoints on an existing database; it does not alter passwords or insert users. Fresh initialization includes it.
- Download the official AWS RDS CA bundle to ignored `certs/global-bundle.pem`; RDS connections use verified TLS. Instructions are in the [startup manual](../../docs/LEVANTAR-V2.md).

## Conventions
- `snake_case`, plural table names.
- Provider integration tables with `esl_` prefix.
- Opaque external IDs stored as text.
- Auditable, idempotent operation records.

## Primary artifacts
- `fast-price-v2.schema.sql`: initial SQL schema draft.
- `migrations/`: migration files per environment rollout.
- `seeds/001_zkong_provider.sql`: idempotent provider-catalog seed; contains no credentials.
- `seeds/002_zkong2_simulator.sql`: local-only second adapter catalog entry.
- `seeds/003_multi_provider_demo.sql`: local demo company, two provider connections, seven products, and seven labels split between them.
- `migrations/002_preserve_binding_history_on_label_reroute.sql`: keeps historical bindings tenant-scoped while allowing a safely unbound label to move to another connection.
- `migrations/003_add_v2_authentication.sql`: adds independent V2 users with role and company constraints; does not import V1 users or passwords.

## Baseline guarantees
- Multiple active ESL connections per company and multiple accounts per provider.
- Every label belongs to exactly one provider connection at a time.
- Product-label bindings inherit and enforce the label connection.
- Products remain provider-neutral and can have one resource mapping per connection.
- Provider routing is resolved server-side from persisted data.
- No provider-specific columns in V2 schema.

## Integrity rules
- Composite foreign keys enforce company consistency for labels, products, stores, connections, and bindings.
- A label has at most one pending/active binding.
- External identifiers are opaque text unique within their connection and resource scope.
- A connection change is prohibited while a label has a pending/active binding and must be audited as a reassignment workflow.
- Provider non-secret settings and secret input use separate JSON Schemas; secret values are never seeded or returned to clients.
- The demo seed reuses a small set of display/product values for functional testing but creates new V2 IDs and never copies V1 IDs, credentials, settings, or records wholesale.
