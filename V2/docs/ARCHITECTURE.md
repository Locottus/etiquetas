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

## Current executable scope: simulator only

The domain routes in `backend-v2/src/demo` are mounted **only** when `V2_DEMO_MODE=true`.
They do not implement production provider onboarding. All external-operation paths require an
installed adapter declaring `simulated: true`; neither a catalog entry nor browser-supplied config
can enable a physical provider. The `zkong` key currently resolves to a simulator, not the V1 client.
`generic-simulator` is installed but not seeded in the catalog, allowing the onboarding flow to be
exercised without registering code dynamically.

### Independent ZKONG2 protocol exercise

The existing `zkong2-simulator` key now resolves to a separate driver, version
`1.1.0-simulator`, backed by a fictional provider emulator. It translates canonical
publication/binding/unbinding into `item.upsert`, `display.attach` and `display.detach`.
Neither this protocol nor the name represents a certified manufacturer's API.

The emulator scopes items, displays and receipts by company, connection and external
store. Item IDs also include the canonical product UUID, so equal SKUs do not alias
products. Binding requires prior publication in that scope. Replaying a command
with the same key/payload returns its receipt without repeating side effects; a
changed payload conflicts. A replayed old detach cannot remove a newer attachment.
The driver rejects incomplete receipts or confirmations for different identities.

Both ZKONG and ZKONG2 use the same neutral binding service and persisted-label
routing; no provider-native public routes were added. Tests use the real drivers
with a strict database fake, not a live database. Emulator state and driver mapping
caches are process-local and disappear on restart; this does not solve durable
reconciliation, the store-scoped database mapping limitation below, or physical
label verification.

Administrator onboarding is restricted to active stores of `V2-DEMO-MULTIPROVIDER`:

| Endpoint under `/api/v2` | Contract |
| --- | --- |
| `GET /admin/adapters` | `{adapters:[{adapterKey,version,simulated,capabilities}]}` from the installed registry; no functions, schemas or secrets |
| `POST /admin/providers` | `{code,displayName,adapterKey}`; installed simulator required; version, schemas and capabilities are server-derived; returns the provider (`201`) |
| `GET /admin/stores` | `{stores:[{id,code,name}]}` of the active demo company only |
| `POST /admin/connections` | `{providerId,name,storeId,externalStoreId}`; atomically creates an active connection with `simulationProfile:"SIMULATED"` and an active same-company store mapping (`201`) |
| `POST /admin/labels` | `{connectionId,storeId,displayCode}`; atomically enrolls available simulator inventory and its connection-scoped label identity mapping (`201`) |
| `POST /admin/labels/:labelId/enroll-target` | `{connectionId,externalId}`; explicitly enrolls a target simulator identity for the **existing** demo label UUID without creating another label or changing its route (`201`) |

Provider code format is `^[a-z][a-z0-9_-]{1,59}$`. The existing schema permits one catalog entry per
adapter key: duplicate code/adapter returns `409`. Connections support multiple accounts of a
provider; case-insensitive duplicate names within the demo company return `409`. A duplicate
display code conflicts only within its own connection; identical codes across accounts/providers
are permitted and must be disambiguated by local label UUID/connection. No credentials are
accepted or returned by the simulator connection flow. Invalid UUIDs and input return `400`
Problem Details, unavailable resources return `404`, lifecycle/capability conflicts return `409`.

`GET /admin/connections` retains its existing fields and adds `storeId`, `storeCode`, `storeName`
and `externalStoreId` for active mappings. Customer workspace connection `capabilities` are the
intersection of installed simulator capabilities, provider catalog permissions and connection
override denials: an override cannot elevate a denial. `canBind` additionally requires an active
connection/enabled provider and both `bindings` and `products`; `canUnbind` requires that lifecycle
state and `unbinding`. Both admin/customer label catalogs expose `storeId` and `storeMapped`;
the latter requires an active same-company store mapping and active store. These are advisory:
the mutation path revalidates all constraints under its reservation.

## Simulator runtime flow
1. Resolve tenant from JWT.
2. Load the label and verify it belongs to that tenant.
3. Resolve its active connection and provider adapter.
4. Validate active store mapping, effective capabilities, available inventory and product store
   compatibility (company-wide products have a null store; store-specific products must match).
5. Lock the label, check idempotency/history, and **commit** a pending binding and operation log
   before any adapter call. The existing partial unique index also reserves the label.
6. Publish the product in that connection/store and call the simulator binding operation.
7. Atomically persist the binding, label state and successful operation. Binding metadata pins
   the original store/external label identity for later unbinding.

`POST /customer/bindings` accepts `{productId,labelIds,idempotencyKey}` (1–20 unique UUIDs).
Client routing overrides are rejected. Results are per-label `succeeded`, `rejected`, or `pending`;
summary includes `succeeded`, `failed` (rejected only), and `pending`. Neutral codes include
`CAPABILITY_NOT_SUPPORTED`, `STORE_MAPPING_MISSING`, `PRODUCT_STORE_MISMATCH`,
`LABEL_NOT_AVAILABLE`, `LABEL_HAS_ACTIVE_BINDING`, `PROVIDER_CONNECTION_INACTIVE`,
`IDEMPOTENCY_CONFLICT`, and `OPERATION_OUTCOME_UNKNOWN`. A key is scoped to tenant, operation
and label; replay requires the same product, does not call adapters again, and preserves the
original binding identity even after that binding is unbound.

`POST /customer/bindings/:bindingId/unbind` accepts optional `{idempotencyKey}`. Legacy calls
derive a deterministic key from the immutable binding ID. Unbind reserves the intent in the
existing binding before calling the adapter, uses its original connection/store/label identity,
preserves unbound history, and atomically releases the label only if no later binding exists and
the label still belongs to that connection. The response is `status:"unbound"` or
`status:"pending", code:"OPERATION_OUTCOME_UNKNOWN"`. Replays never alter a subsequent binding.
Cleanup is deliberately blocked while provider/connection is disabled, or unbinding capability
is denied; there is no privileged forced cleanup endpoint.

An exception, nonconfirmed adapter outcome, crash, or local persistence failure after reservation
leaves a pending/active reservation and pending operation rather than marking it retryable
failed. Same-key retries return the stored result; other intents cannot take the reserved label.
There is **no automatic reconciliation worker or administrative resolution endpoint yet**.
Investigate operation IDs/correlation logs and reconcile simulator state before changing a
reservation; do not delete reservations or blindly retry against physical infrastructure.

For provider discovery, inventory import, or connection administration, `connectionId` is explicit and authorized. It must never be inferred from an arbitrary client-supplied provider code.

## Routing invariants
- A company can have zero, one, or many active ESL connections.
- A label belongs to exactly one connection at a time.
- A binding inherits `connectionId` from its label; request bodies do not choose it.
- A product is provider-neutral and can have mappings in many connections.
- A product-label binding may execute only when company, label, product, store mapping, and connection are consistent.
- Reassigning a label to another connection is an audited workflow: unbind, verify provider state, remap, then activate.
- Simulator reassignment additionally requires an existing `label` resource identity mapping for
  that exact local label UUID in the target connection and an active mapping for the label's
  store. A matching display code alone never proves physical identity. Enrollment creates a new
  local label in its selected connection; it is not a cross-network migration mechanism.
- To move an existing available/unbound simulator label, first call
  `POST /admin/labels/:labelId/enroll-target` with a different target `connectionId` and an explicit
  opaque `externalId` (trimmed, 1–180 characters). The target must be an installed simulator with
  enabled provider, active same-company connection, active store, and active mapping for the
  original label's store. Pending/active bindings and unavailable inventory block enrollment.
  The response is
  `{labelId,connectionId,externalId,externalStoreId,simulated:true,routingChanged:false,unchanged:false}`.
  Repeating the identical enrollment returns `201` with `unchanged:true`; different existing
  identity returns `409 LABEL_IDENTITY_CONFLICT`, never an overwrite. Another local label with
  the same display code in the target returns `409 TARGET_LABEL_CONFLICT`; occupied external
  identities return `409 RESOURCE_ALREADY_EXISTS`. Enrollment and its audit event are atomic.
  Then call the existing `POST /admin/labels/:labelId/connection` with `{connectionId}` to reroute.
  Do **not** call `POST /admin/labels` to prepare an existing label for rerouting: that creates a
  different canonical label and can cause a target display-code collision. Concurrent target
  inventory collisions also make rerouting return `409`, without changing the original route.
  Explicit enrollment is a synthetic simulator assertion, not physical ownership verification;
  real provider discovery/proof remains a production blocker.
- Legacy seeded simulator labels may derive their initial external identity from their own
  current inventory code on bind. This simulator-only compatibility path is not a production
  identity/discovery implementation.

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

## Production target controls (not yet implemented)
- Retry with exponential backoff only for idempotent operations.
- Circuit breaker by company connection.
- Strict secret redaction in logs and audit snapshots.
- Queue-backed bulk operations with resumable workers.

## CRM scope
- Provider lifecycle by company: create multiple connections, test, preflight, activate, rotate, deactivate.
- Mapping lifecycle: stores and resources by connection.
- Operational visibility: sync health, operation history, correlation IDs.

## Remaining production gates
- A separate production broker/router, installed certified real adapter packages, schema validation
  and adapter-version compatibility checks. Do not expose the demo router in production.
- Server-only secret manager integration/rotation, endpoint allowlists and provider-specific
  authentication, preflight and activation; current simulator registration is not certification.
- Verified inventory discovery/import, physical label identity/ownership proof and safe
  reassignment/reconciliation. There is no browser workflow to manufacture target identity proof.
- Durable outbox/queue workers, leases/timeouts, bounded retry policy, circuit breakers,
  idempotency-key retention/uniqueness guarantees, observability and operator reconciliation.
- Store-scoped product mapping design: current schema has one `product` mapping per connection
  and local product, so publishing that product in another store replaces that mapping. This is
  acceptable only for this bounded simulator; production needs store-scoped mapping/reuse rules.
- Authorization/audit policy for production lifecycle changes, secret redaction verification,
  provider contract/sandbox tests and real PostgreSQL integration/concurrency tests. Current
  regressions use strict in-memory DB fakes, never a configured/live database.

## ZKONG migration target
V1 behavior has **not** been connected to the V2 `zkong` simulator. A future real adapter must
implement the provider's supported authentication protocol and pass its sandbox/contract and
security gates before activation. No V1 bridge, credentials or physical network calls are enabled
by this work.
