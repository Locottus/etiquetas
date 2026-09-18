# V2 Architecture Blueprint (ESL CRM)

## Core design
- API-first backend with provider-neutral operation routes.
- Active connection resolution by `empresaId` from auth context.
- Provider adapters loaded by `adapter_key` from provider catalog.
- Canonical errors using `application/problem+json`.

## Runtime flow
1. Resolve tenant from JWT.
2. Resolve active connection in `esl_connections`.
3. Validate capability for requested operation.
4. Execute operation through adapter.
5. Persist operation log and return normalized result.

## Best-practice controls
- Retry with exponential backoff only for idempotent operations.
- Circuit breaker by company connection.
- Strict secret redaction in logs and audit snapshots.
- Queue-backed bulk operations with resumable workers.

## CRM scope
- Provider lifecycle by company: create, test, preflight, activate, rotate, deactivate.
- Mapping lifecycle: stores and resources by connection.
- Operational visibility: sync health, operation history, correlation IDs.
