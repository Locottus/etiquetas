# backend-v2

Node.js backend for ESL CRM V2.

## Responsibilities
- Neutral provider API endpoints.
- Provider resolution by company active connection.
- Adapter registry and dispatcher.
- Idempotent operation orchestration and logging.
- RBAC and tenant isolation.

## Planned modules
- `src/modules/provider-catalog`
- `src/modules/provider-connections`
- `src/modules/provider-dispatcher`
- `src/modules/provider-operations`
- `src/modules/stores`
- `src/modules/products`
- `src/modules/labels`
- `src/modules/templates`
- `src/modules/access-points`
- `src/modules/media`

## Quality baseline
- Contract tests per provider adapter.
- Integration tests for company routing and isolation.
- Problem+json errors and correlation IDs.
