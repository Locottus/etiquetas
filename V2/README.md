# ESL CRM V2 Workspace

This folder contains the new V2 program for a multi-provider ESL CRM platform.

## Goals
- Run V2 with a new database: `fast-price`.
- Support multiple ESL providers through neutral APIs.
- Route operations by authenticated company and active ESL connection.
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
- `scripts`: Bootstrap, verification, and migration scripts.
- `docs`: Architecture decision records and implementation playbooks.

## Governance
- No provider-specific public routes.
- No provider credentials in browsers.
- Idempotency and correlation IDs on mutable operations.
- Capability checks before provider operations.
