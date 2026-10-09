# ESL CRM V2 Workspace

This folder contains the new V2 program for a multi-provider ESL CRM platform.

## Goals
- Run V2 with a new database: `fast-price`.
- Start with an empty V2 business dataset; V1 records are test data and will not be migrated.
- Support multiple simultaneous ESL providers per company through neutral APIs.
- Route label operations by the label's assigned ESL connection, never by a company-wide default.
- Publish/map a product in the same connection as the label selected for binding.
- Keep provider-specific logic isolated in adapters.

## Workspace layout
- `apps/backend-v2`: API, provider dispatcher, tenant routing, operations.
- `apps/frontend-administrator-v2`: Company admin CRM for provider lifecycle.
- `apps/frontend-customer-v2`: Customer portal with capability-driven UX.
- `apps/dama-productd-v2`: Neutral import client for product publication.
- `packages/shared-contracts`: Canonical DTOs, schemas, error codes.
- `packages/provider-sdk`: Adapter interfaces and provider onboarding kit.
- `packages/shared-ui`: Shared UI primitives and design tokens.
- `infrastructure/db`: Database artifacts for `fast-price`.
- `infrastructure/observability`: Metrics, tracing, alert policies.
- `infrastructure/security`: Secrets, crypto, and security baseline.
- `scripts`: Clean bootstrap, provider seed, and verification scripts.
- `docs`: Architecture decision records and implementation playbooks.

## Governance
- No provider-specific public routes.
- No provider credentials in browsers.
- A company may have multiple active connections, including multiple accounts for one provider.
- `label.connectionId` is immutable while the label has an active or pending binding.
- The backend derives the destination connection from the persisted label; clients cannot override it.
- Idempotency and correlation IDs on mutable operations.
- Capability checks before provider operations.

## Local runtime
- For an external PostgreSQL/RDS database, select `COMPOSE_FILE=docker-compose.rds.yml` in ignored `.env`, configure the separate `V2_DB_*` connection fields and verified TLS, and initialize a dedicated `esl_v2` schema before starting the API. This mode never starts local PostgreSQL and forces demo mode off; see the manual linked below.
- Copy `.env.example` to `.env` and set a strong local `V2_DB_PASSWORD`. Set `V2_DEMO_MODE=true` only for the local simulator.
- With the default Compose file, start the isolated PostgreSQL and API stack with `docker compose up --build -d` from this folder.
- API liveness: `http://localhost:5002/api/v2/health`.
- API/database readiness: `http://localhost:5002/api/v2/ready`.
- PostgreSQL is published on port `5433` and uses the dedicated `fast-price-v2-data` volume.
- Demo API routes require V2 JWT login and exist only for local simulator testing. Compose binds the API and database to `127.0.0.1`; never enable demo mode in production.
- Local logins are separate from V1: Admin and demo Customer emails/passwords are configured in the ignored `.env` file. Admin tokens carry the `platform_admin` role; Customer tokens are bound to one company.

For a complete Windows/PowerShell walkthrough, including both Angular portals, see [Manual para levantar ESL CRM V2](./docs/LEVANTAR-V2.md).
