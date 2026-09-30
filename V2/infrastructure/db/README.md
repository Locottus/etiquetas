# fast-price V2 Database

This folder defines the greenfield data plane for ESL CRM V2.

V2 starts with an empty business dataset. There is no V1 data import, table reuse, backfill, or production cutover. Versioned `migrations/` evolve only the V2 schema between V2 releases and environments.

## Conventions
- `snake_case`, plural table names.
- Provider integration tables with `esl_` prefix.
- Opaque external IDs stored as text.
- Auditable, idempotent operation records.

## Primary artifacts
- `fast-price-v2.schema.sql`: initial SQL schema draft.
- `migrations/`: migration files per environment rollout.
- `seeds/001_zkong_provider.sql`: idempotent provider-catalog seed; contains no credentials.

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
