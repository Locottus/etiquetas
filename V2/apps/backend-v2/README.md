# backend-v2

Node.js backend for ESL CRM V2.

## Responsibilities
- Neutral provider API endpoints.
- Multiple active provider connections per company.
- Provider resolution from the persisted label connection for label-scoped operations.
- Authorized explicit connection selection for provider discovery/import operations.
- Adapter registry and dispatcher.
- Idempotent operation orchestration and logging.
- RBAC and tenant isolation.

## Planned modules
- `src/modules/companies`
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
- `src/adapters/zkong`

## Company onboarding
- Company creation is provider-neutral and succeeds without an ESL connection.
- Provider connections are child resources under the company and are created independently through idempotent commands.
- An optional onboarding command may request several connections, but backend persists a resumable workflow and returns one result per connection; it is not a distributed transaction against provider APIs.
- A failed connection test leaves that connection in `action_required` or `draft` and never rolls back the company or another successful connection.
- There is no `company.providerId` or implicit default provider. All later routing follows the persisted label connection.
- Authorization verifies platform/company scope for every connection operation.

## Dispatch rules
- `bind`, `unbind`, `refresh`, template assignment, and label status use the label's `connectionId`.
- The product remains canonical and provider-neutral; its external mapping is resolved or created in that connection.
- DTOs may include `connectionId` as read-only context. Mutation endpoints must reject or ignore attempts to override the label connection.
- Connection administration and inventory discovery require an explicit authorized `connectionId` path/query parameter.
- Adapter clients, authentication, payload mappers, and native error codes stay under the adapter boundary.

## ZKONG migration
Port the existing Python RSA login to `src/adapters/zkong/zkong-auth.js` using built-in `node:crypto` with DER/SPKI and PKCS#1 v1.5 padding. Run Python/Node contract and live parity tests before disabling the bridge. Cache sessions by `connectionId`, never globally.

## Quality baseline
- Contract tests per provider adapter.
- Integration tests for company isolation, label routing, forged connection rejection, and two simultaneous providers.
- Reconciliation tests for provider success followed by local transaction failure and ambiguous timeouts.
- Company onboarding tests for zero, one, many, duplicate-provider connections, and partial provider failure.
- Problem+json errors and correlation IDs.

## Current implementation
- `npm install` installs the backend and its local V2 packages.
- `npm test` runs the API HTTP tests.
- `npm start` starts the API on port `5000` by default; set `PORT` to override it.
- `GET /api/v2/health` is the initial liveness endpoint.
