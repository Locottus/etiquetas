# V2 Architecture Blueprint (ESL CRM)

## Core design
- API-first backend with provider-neutral operation routes.
- Tenant resolution by `companyId` from auth context.
- Destination resolution by the persisted label's `connectionId` for label-scoped operations.
- Explicit `connectionId` selected from an authorized server-side catalog for discovery/import operations that do not yet have a label.
- Provider adapters loaded by `adapter_key` from provider catalog.
- Canonical errors using `application/problem+json`.

## Frontend component structure
- Both V2 Angular frontends keep each component in its own folder.
- Component logic, template, styles, and tests are separate files: `.component.ts`, `.component.html`, `.component.css`, and `.component.spec.ts`.
- Templates and styles must not be inline in the TypeScript component definition.
- Component tests are colocated with the component and cover its relevant states and behavior.

## Runtime flow
1. Resolve tenant from JWT.
2. Load the label and verify it belongs to that tenant.
3. Resolve its active connection and provider adapter.
4. Validate store mapping and effective capabilities.
5. Ensure the product has a mapping in that connection; publish it there when required and supported.
6. Execute the binding or label operation through the adapter.
7. Persist binding and operation logs and return a normalized result.

For provider discovery, inventory import, or connection administration, `connectionId` is explicit and authorized. It must never be inferred from an arbitrary client-supplied provider code.

## Routing invariants
- A company can have zero, one, or many active ESL connections.
- A label belongs to exactly one connection at a time.
- A binding inherits `connectionId` from its label; request bodies do not choose it.
- A product is provider-neutral and can have mappings in many connections.
- A product-label binding may execute only when company, label, product, store mapping, and connection are consistent.
- Reassigning a label to another connection is an audited workflow: unbind, verify provider state, remap, then activate.

## Backend broker
The provider dispatcher is an application-layer broker, not a generic pass-through proxy. It resolves context, enforces tenant and capability rules, normalizes DTOs and errors, applies resilience policies, and invokes a registered adapter. Public APIs remain provider-neutral; provider-specific controllers or clients remain private to `adapters/<provider-code>`.

## Industry patterns adopted
- **IoT device registry/digital twin:** the local label and binding records are the business source of truth; provider state is observed state that must be reconciled.
- **Payment orchestration:** credentials remain tokenized/server-side, routing is deterministic from persisted context, and each external processor is isolated behind a normalized adapter.
- **Controller reconciliation:** ambiguous timeouts and drift create reconciliation work instead of assuming success or blindly repeating non-idempotent commands.
- **Hexagonal architecture/anti-corruption layer:** provider-native IDs, payloads, errors, and authentication do not leak into domain entities or public APIs.

## Contract standards
- OpenAPI 3.1 and JSON Schema 2020-12 for public DTOs and provider config schemas.
- RFC 9457 Problem Details (`application/problem+json`) for canonical API errors.
- OpenTelemetry semantic conventions for traces, metrics, and correlation across API, queue, worker, and adapter.
- OWASP API Security Top 10 controls, especially object-level authorization for tenant and connection resources.
- Optimistic concurrency/version fields plus idempotency keys for mutable operations.

## Best-practice controls
- Retry with exponential backoff only for idempotent operations.
- Circuit breaker by company connection.
- Strict secret redaction in logs and audit snapshots.
- Queue-backed bulk operations with resumable workers.

## CRM scope
- Provider lifecycle by company: create multiple connections, test, preflight, activate, rotate, deactivate.
- Mapping lifecycle: stores and resources by connection.
- Operational visibility: sync health, operation history, correlation IDs.

## ZKONG first adapter
The current V1 behavior becomes the `zkong` adapter. Migrate `encriptar/encrypt.py` to Node with `node:crypto`: fetch the DER public key, create an SPKI key, encrypt with `RSA_PKCS1_PADDING`, and call `/zk/user/login`. Keep the Python bridge only as a temporary fallback until contract and live parity tests pass; do not expose either implementation outside the adapter.
