# ESL CRM V2 Workspace

This folder contains the new V2 program for a multi-provider ESL CRM platform.

## Goals
- Run V2 with a new database: `fast-price`.
- Start with an empty V2 business dataset; V1 records are test data and will not be migrated.
- Support multiple simultaneous ESL providers per company through neutral APIs.
- Route label operations by the label's assigned ESL connection, never by a company-wide default.
- Publish/map a product in the same connection as the label selected for binding.
- Keep provider-specific logic isolated in adapters.

The proposed product direction beyond ESL is documented in
[Retail operations platform requirements](./docs/REQUERIMIENTO_PRODUCTO_PLATAFORMA_OPERACIONES_RETAIL_V2.md).
It is a target for discovery and phased planning, not a claim that every described capability is
currently implemented or production-ready.

## Workspace layout
- `apps/backend-v2`: API, provider dispatcher, tenant routing, operations.
- `apps/frontend-administrator-v2`: Company admin CRM for provider lifecycle.
- `apps/frontend-customer-v2`: Customer portal with capability-driven UX.
- `apps/dama-productd-v2`: C# WinForms product import daemon; SQL Server/Excel ingestion and explicit V2 connection-scoped import/publication.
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
- For an external PostgreSQL/RDS database, configure the RDS credentials and initialize a dedicated `esl_v2` schema before starting the API. `bash start.sh` selects the RDS Compose file, verifies TLS, and never starts local PostgreSQL; see the manual linked below.
- Copy `.env.example` to `.env` and set a strong local `V2_DB_PASSWORD`. Set `V2_DEMO_MODE=true` only for the local simulator.
- With the default Compose file, start the isolated PostgreSQL and API stack with `docker compose up --build -d` from this folder.
- On EC2, configure the RDS credentials and V2 application secrets in `.env`, then run `bash start.sh` from this folder. The script starts only the API against the `fast-price` RDS instance, downloads the AWS CA bundle if needed, and binds the API to `127.0.0.1:5002`.
- API liveness: `http://localhost:5002/api/v2/health`.
- API/database readiness: `http://localhost:5002/api/v2/ready`.
- PostgreSQL is published on port `5433` and uses the dedicated `fast-price-v2-data` volume.
- Demo API routes require V2 JWT login and exist only for local simulator testing. Compose binds the API and database to `127.0.0.1`; never enable demo mode in production.
- Local logins are separate from V1: Admin and demo Customer emails/passwords are configured in the ignored `.env` file. Admin tokens carry the `platform_admin` role; Customer tokens are bound to one company.

For a complete Windows/PowerShell walkthrough, including both Angular portals, see [Manual para levantar ESL CRM V2](./docs/LEVANTAR-V2.md).
User manuals for the deployed portals are available at [Administrator V2 manual](./docs/MANUAL_USUARIO_ADMIN_V2.md) and [Customer V2 manual](./docs/MANUAL_USUARIO_CLIENTE_V2.md).
For automated serverless AWS deployments (ECS Fargate + S3/CloudFront), see [Deploy AWS serverless automatico](./docs/DEPLOY_AWS_SERVERLESS_AUTOMATICO.md).
The notification architecture, AWS configuration, security boundaries, validation status and remaining event integrations are documented in [AWS notifications](./docs/NOTIFICACIONES_AWS.md).

## Multiprovider workspace improvements

Provider resource assignment and reproducible 10K/50K load-test results are documented in [assignments and load testing](./docs/ASIGNACIONES_Y_CARGA_V2.md). Migration 014 is required for assignment reservations and queue indexes. ZKONG template assignment is limited to the documented scene-4 contract and single-product canonical bindings; other scenes fail closed.

The production synchronization flow now persists independent product/store/connection jobs, supports shared canonical stores, and exposes a single customer update action. See [Multiprovider operations and deployment](./docs/MULTIPROVIDER_OPERATIONS.md). Existing databases require migration 011 with a coordinated backend deployment; do not apply it while the old API is serving traffic.

Both V2 portals share an interaction/accessibility baseline while retaining their
existing visual identity. Search and provider/connection filters, explicit loading
and retry feedback, keyboard-friendly mobile navigation, readable inventory rows
and bounded initial rendering are described in the
[shared UI guide](./packages/shared-ui/README.md).

In local simulator mode, the administrator can register a **server-installed
simulated adapter** in the provider catalog, create multiple independent
connections/accounts with a store mapping and enroll simulated labels. These
routes do not configure real provider credentials or install executable adapters
from the browser. Production mode has a separate backend registry and provisioning
API; the real ZKONG adapter, encrypted credentials, inventory import, operation
history and reconciliation are implemented. This does not mean every V1 feature
or a second real provider is available. See the
[provider onboarding guide](./docs/PROVIDER_ONBOARDING_TEMPLATE.md) and
[production readiness checklist](./docs/PRODUCTION_READINESS.md).

Customer binding uses an explicitly selected product and at most 20 labels. The
persisted label still determines its destination; provider/connection filters
only narrow the inventory and never override routing. Duplicate scanned codes
require disambiguation. Partial outcomes retain unsuccessful selections for
review, and transport retries preserve the operation's idempotency key.

The simulator and production provisioning paths are separate. Keep
`V2_DEMO_MODE=false` in production and use the production registry for real
provider operations. The initial supported production scope is ZKONG; additional
manufacturers require their own installed, tested and certified adapters. Complete
the [production readiness checklist](./docs/PRODUCTION_READINESS.md) before a
general rollout.

### Independent ZKONG2 driver

`zkong2-simulator` now uses its own driver and a fictional, in-memory provider
protocol (`item.upsert`, `display.attach`, `display.detach`), rather than sharing
the ZKONG simulator implementation with a different prefix. This is **not** a
second real ZKONG account or a certified manufacturer's API.

- Products are published before binding, with separate identities per company,
  connection, store and canonical product ID. Equal SKUs do not merge products.
- Emulated bindings and idempotency receipts are isolated by company/account/store.
  A product published in one account cannot bind a label in another.
- Driver responses are normalized to the existing provider-neutral contract.
  Missing product mappings, conflicting keys and invalid responses fail explicitly.
- The existing ZKONG2 catalog entry and `zkong2-simulator` adapter key remain
  compatible; the simulator seed advertises version `1.1.0-simulator` and unbinding.
  No seed or database update is run automatically by this change.
- Tests exercise mixed-driver routing, bind/unbind, duplicate codes, account/store
  isolation, replay safety and pending reservations after persistence failure.

Provider-emulated state is process-local and disappears on restart. It is for
isolated tests and local demo use only, not durable reconciliation or evidence of
physical label ownership. This simulator is not the production ZKONG adapter and
does not certify a second manufacturer.
