# fast-price V2 Database

This folder defines the greenfield data plane for ESL CRM V2.

## Conventions
- `snake_case`, plural table names.
- Provider integration tables with `esl_` prefix.
- Opaque external IDs stored as text.
- Auditable, idempotent operation records.

## Primary artifacts
- `fast-price-v2.schema.sql`: initial SQL schema draft.
- `migrations/`: migration files per environment rollout.

## Baseline guarantees
- Single active ESL connection per company.
- Provider routing resolved server-side.
- No provider-specific columns in V2 schema.
