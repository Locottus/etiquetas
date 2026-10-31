# ESL CRM V2 Roadmap

## Vision
Build a multi-tenant CRM platform where each company can operate labels from multiple manufacturers simultaneously through one neutral contract. The selected label determines the provider connection used for binding and subsequent operations.

## Product pillars
- Provider lifecycle CRM
- Company-scoped operations
- Capability-driven UX
- Secure secret lifecycle
- Observable and resilient sync engine

## Delivery streams
- Platform core (backend-v2 + fast-price)
- Admin CRM (frontend-administrator-v2)
- Customer operations (frontend-customer-v2)
- Import client modernization (dama-productd-v2)
- Provider onboarding factory (provider-sdk + contract tests)

## Current status (2026-10-23)
The platform core, tenant-scoped label routing, production ZKONG adapter, encrypted provider
credentials, admin connection/inventory workflows, customer binding, operation history, optional
durable bind/unbind outbox, and ambiguous-outcome reconciliation are implemented. The October 22
implementation log records backend, frontend, build and isolated PostgreSQL integration checks.

The immediate milestone is a controlled ZKONG production pilot, not general multi-provider
availability. See the [production readiness checklist](./PRODUCTION_READINESS.md) for the remaining
launch gates. A second real provider, broader provider feature parity and store-scoped product
mapping remain separate work.

## Next milestones
1. Deploy migration 011 and the durable product synchronization worker; configure canonical shared stores and verify per-target recovery. See [multiprovider operations](./MULTIPROVIDER_OPERATIONS.md).
2. Complete and record the customer-facing physical-label pilot, including an ambiguous outcome
   and successful reconciliation.
3. Verify production configuration, alerting, backup restoration, credential rotation and rollback.
4. Certify each additional real provider independently through the provider SDK and contract tests.

## Multi-provider target scenario (not a current production guarantee)
One company has active ZKONG and Provider B connections. A ZKONG label and a Provider B label can bind to the same local product. The backend creates independent product mappings, routes each operation to the correct adapter, and prevents cross-connection binding even if a client tampers with the payload.

During company creation, the administrator may configure both connections, configure only ZKONG, or defer provider setup entirely. If Provider B authentication fails, the company and successful ZKONG connection remain available while Provider B is marked `action_required` for later retry.
