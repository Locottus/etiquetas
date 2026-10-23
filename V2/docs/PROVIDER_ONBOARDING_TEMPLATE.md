# Provider Onboarding Template (from API Manual)

Use this template when integrating a new ESL provider.

## Current status and safe simulator exercise

This is a **production planning/certification template**, not a claim that the current demo is a
production integration. `V2_DEMO_MODE=true` mounts simulator routes only; production mode does
not expose them. Installed `zkong`, `zkong2-simulator`, and `generic-simulator` descriptors are
in-memory simulators and perform no network calls.

`zkong2-simulator` version `1.1.0-simulator` has an independent driver and fictional
item/display protocol, not a renamed ZKONG implementation. It requires publication
before binding and keeps separate product identities, bindings and idempotency
receipts per company/account/store. Its emulator state is lost on restart.
The simulator tests cover the provider-neutral service with both drivers plus
protocol mapping, replay and scope isolation. They do not certify a real manufacturer's API
or physical hardware; PostgreSQL integration behavior is checked separately by the backend's
isolated-schema integration tests.

To exercise onboarding as an authenticated platform administrator:

1. `GET /api/v2/admin/adapters` and `GET /api/v2/admin/stores`.
2. `POST /api/v2/admin/providers` with `{code,displayName,adapterKey}` using an installed,
   simulated adapter not already in the catalog (initially `generic-simulator`). Code must match
   `^[a-z][a-z0-9_-]{1,59}$`. Server registry metadata determines version, capabilities and schemas.
   Duplicate provider code or adapter key returns `409`; unknown/real adapter returns `400`.
3. `POST /api/v2/admin/connections` with `{providerId,name,storeId,externalStoreId}`. The provider
   must be enabled with an installed simulator, and the store must be active in
   `V2-DEMO-MULTIPROVIDER`. This transaction creates an active `SIMULATED` account plus its active
   store mapping. Repeat with another name to simulate a second account of the same provider;
   duplicate company connection names (case-insensitive) return `409`. Do not send secrets.
4. `POST /api/v2/admin/labels` with `{connectionId,storeId,displayCode}` creates available simulator
   inventory **and its label identity mapping** for that active mapped account. Identical display
   codes in different connections are valid; duplicates in one connection return `409`.
5. Use Customer workspace under the customer's JWT company (or an explicitly scoped/audited
   platform-admin company). Bind at most 20 labels by UUID using
   `{productId,labelIds,idempotencyKey}`. Reuse the same key only for retries of that same product
   and label intent. Unbind by the returned binding UUID with optional `{idempotencyKey}`; legacy
   callers get a deterministic binding-scoped key.
6. To reroute an **existing** available/unbound simulator label, do not create a second label.
   First `POST /api/v2/admin/labels/:labelId/enroll-target` with
   `{connectionId,externalId}` (explicit opaque target identity, 1–180 trimmed characters).
   The target must be a different active same-company simulator account with enabled provider
   and active mapping for the original label's store. It returns `201`
   `{labelId,connectionId,externalId,externalStoreId,simulated:true,routingChanged:false,unchanged:false}`.
   Identical retries return `unchanged:true`; conflicting existing identity or a different target
   local label with the same display code returns `409`. No routing or identity overwrite occurs.
   Then `POST /api/v2/admin/labels/:labelId/connection` with `{connectionId}` performs the audited
   reroute. Pending/active bindings must first be unbound or reconciled. This explicit synthetic
   enrollment does not certify physical label ownership on a real network.

Inspect workspace `connections[].capabilities`, `canBind`, `canUnbind` and `labels[].storeMapped`.
Capabilities cannot be elevated by connection overrides; active/enabled lifecycle checks remain
mandatory. Products scoped to a store cannot bind labels in another store. Unknown outcomes
return `pending`/`OPERATION_OUTCOME_UNKNOWN`, keep the reservation, and are not automatically
retried. Disabled accounts/providers cannot bind **or unbind** in this simulator. Reassignment
requires a verified target label resource mapping for the same local UUID and an active target
store mapping; copying a display code does not prove physical ownership.

See [ARCHITECTURE.md](ARCHITECTURE.md) and [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) for
the current contracts and launch gates. V2 already has a production ZKONG adapter; this simulator
exercise does not enable or certify it. For each **new** real provider, implement and certify
secret-backed configuration, preflight, inventory discovery, store-scoped product mappings,
durable operation handling, reconciliation and operator recovery, provider-version/capability
compatibility, contract tests and database integration coverage before activation.

## 1) Provider profile
- Provider code:
- Adapter key and version:
- API version:
- Auth model:
- Rate limits:
- Sandbox availability:
- Label identity fields and uniqueness scope:
- Store/account hierarchy:

## 2) Capability mapping
- Stores: read/write/delete
- Products: read/publish/delete
- Labels: read/bind/unbind/refresh
- Templates: read/bind
- Access points: read/assign
- Media: upload/delete
- Product prerequisite for binding: required/optional
- Label reassignment and reconciliation behavior

## 3) Config schema
- Non-secret fields:
- Secret fields:
- Validation rules:
- Outbound host allowlist:
- Secret rotation behavior:

## 4) Endpoint mapping
- Provider endpoint -> Canonical operation
- Request mapper
- Response mapper

## 5) Error normalization
- Provider error code/message -> Neutral error code
- Retryable flags and backoff policy

## 6) Contract tests
- Happy path tests
- Auth failure tests
- Capability-not-supported tests
- Rate limit and timeout tests
- Two active connections for the same company
- Two accounts of this provider for the same company
- Label-routed bind ignores a forged request `connectionId`
- Product mapping is created/reused only in the label connection
- Cross-company and cross-connection binding is rejected
- Idempotent bind/unbind and reconciliation after ambiguous timeout
- Reservation committed before product publication or label mutation; concurrent same-label intents
- Same idempotency key with a different product is rejected; completed historical unbind cannot clear a later binding
- Active same-company store mapping and store-specific product compatibility
- Provider or adapter capability denial cannot be elevated by connection overrides
- Target physical identity proof before reassignment (matching display codes alone are insufficient)

## 7) Operational runbook
- Known failure modes
- Recovery steps
- Escalation contacts
- Circuit-breaker and retry policy
- Provider status reconciliation procedure
- Adapter rollback and version compatibility

## 8) Certification gate
- No credentials or provider tokens reach a browser.
- No public endpoint exposes provider-native request/response contracts.
- External IDs are treated as opaque strings and scoped by connection.
- All capabilities have supported/unsupported contract tests.
- Logs, metrics, and audit events include provider and connection IDs with secrets redacted.
