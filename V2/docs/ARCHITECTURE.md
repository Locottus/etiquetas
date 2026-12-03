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

## Execution modes

The domain routes in `backend-v2/src/demo` are mounted **only** when `V2_DEMO_MODE=true`.
They use installed simulated adapters; neither a catalog entry nor browser-supplied config can
enable a physical provider. In demo mode, `zkong` resolves to a simulator. `generic-simulator` is
installed but not seeded in the catalog, allowing simulator onboarding to be exercised safely.

With `V2_DEMO_MODE=false`, the production registry is used. It contains the real ZKONG adapter and
production provisioning routes for provider connections, encrypted credentials, discovery,
imports, operations and reconciliation. Production `zkong` and demo `zkong` are separate registry
entries and implementations. ZKONG is the current real-provider scope; simulated adapters do not
certify additional manufacturers.

### Independent ZKONG2 protocol exercise

The existing `zkong2-simulator` key now resolves to a separate driver, version
`1.1.0-simulator`, backed by a fictional provider emulator. It translates canonical
publication/binding/unbinding into `item.upsert`, `display.attach` and `display.detach`.
Neither this protocol nor the name represents a certified manufacturer's API.

Production product synchronization and canonical shared stores are now implemented; see [multiprovider operations](./MULTIPROVIDER_OPERATIONS.md) for migration 011 and deployment requirements. These changes do not certify another physical manufacturer.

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
reconciliation or physical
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
The simulator has no automatic reconciliation worker; production has a separate worker and admin
endpoint for eligible ambiguous bind/unbind operations.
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

## Production resilience status
- Bind/unbind can use the durable outbox when `V2_ASYNC_OPERATIONS=true`; it uses database leases,
  bounded retries for pre-send HTTP 429 failures and a per-connection circuit breaker. Timeouts,
  5xx responses and expired leases go to reconciliation as unknown outcomes, not blind replays.
  Synchronous mode remains available and is the current default.
- A reconciliation worker and admin endpoint handle eligible ambiguous bind/unbind outcomes.
- Operation history, correlation IDs, queue health and a token-protected Prometheus metrics endpoint
  are available. Deployment alert rules and on-call response still need verification.
- The outbox covers bind/unbind, not a general resumable bulk-job framework.

## CRM scope
- Provider lifecycle by company: create multiple connections, test, preflight, activate, rotate, deactivate.
- Mapping lifecycle: stores and resources by connection.
- Operational visibility: sync health, operation history, correlation IDs.

## Pre-production gates
- Restrict production CORS to deployed portal origins and keep admin support mode disabled unless
  its access policy, audit coverage and operator procedure have been explicitly approved.
- Deploy migration 011 and the matching backend before using store-scoped product mappings and durable synchronization. Configure shared canonical stores and verify per-target worker recovery; see the multiprovider operations guide.
- Complete an end-to-end customer pilot using an active customer account and physical labels,
  including bind, unbind, an ambiguous outcome and reconciliation. The October 22 implementation
  log records that this customer-account flow was not yet certified.
- Verify deployment alerting, backup restoration, secret rotation and rollback procedures. Live
  ZKONG checks and integration tests do not replace a production recovery exercise.
- Keep initial launch capabilities explicit: ZKONG authentication, preflight, product publication,
  binding and unbinding. Template assignment, access-point assignment and other unported features
  must not be represented as available.
- Treat each additional real provider as a separate certification milestone; simulators do not
  certify a manufacturer's API or physical hardware.

The test suite includes PostgreSQL integration tests against an isolated temporary schema. The
October 22 implementation log records 130 backend tests passing against RDS without changing the
application schema; continue running these checks as release gates.

## ZKONG real adapter (live-validated)
Authentication was ported from V1's Python helper to Node (`src/adapters/zkong/zkong-auth.js`):
RSA-encrypted password, `https://*.zkong.com` host allowlist, timeouts, token cache. The real
adapter (`adapterKey: zkong`, `simulated: false`) lives in `src/adapters/production-registry.js`,
separate from the demo registry. It declares `authentication`, `preflight`, `products`, `bindings`
and `unbinding` (the seed in `infrastructure/db/seeds/001_zkong_provider.sql` must grant the same
keys, otherwise the effective capability is denied). Read-only discovery methods `listStores`,
`listProducts` (`erp/item/list`) and `listLabels` (`bind/findBinds`, bound tags only) feed
onboarding. Additional operations have narrower support: template catalogue sync/read and read-only
access-point discovery are implemented. Assignment is fail-closed to the documented ZKONG contract:
single-product templates in scene 4 and access-point binding by validated MAC. Both still require an
authorized physical pilot before certification.
Product-image upload is implemented but has not been exercised live; video/LCD media is not ported.
Operations take `{ connection, externalStoreId, product, label, idempotencyKey }` where
`externalStoreId` is the numeric ZKONG store id and `label.displayCode` is the price-tag code.
`publishProduct` upserts via `batchImportItem`; `bindLabel` calls `bindItemPriceTag` then a
best-effort refresh (`updateForceByBarCodes`) that runs in the background
(`refreshed: 'scheduled'`; set `connection.config.awaitRefresh=true` to wait for it); `unbindLabel` calls `batchUnbind`. Timeouts/5xx set `outcomeUnknown` (the
broker must keep the reservation), an expired token re-authenticates once, and an
already-bound answer surfaces as `ZKONG_ALREADY_BOUND` instead of being assumed successful.
Login, store discovery, import, bind and unbind were exercised live against `esl-eu.zkong.com`
through the V2 API backed by the RDS `esl_v2` schema.

### Production mode
With `V2_DEMO_MODE=false` and `V2_SECRET_ENCRYPTION_KEY` set, `createApp` builds the real registry
over a Prisma-backed secret store (`src/db/prisma.js` reuses the verified-TLS `pg` pool through
`@prisma/adapter-pg`; the schema is `prisma/schema.prisma`, regenerate with `prisma db pull` +
`prisma generate`; the Docker build runs `prisma generate`). `server.js` refuses to start without a
32+ character `V2_JWT_SECRET` and a valid encryption key, and refuses demo mode when
`NODE_ENV=production`.

- Customer routes (`/customer/workspace`, `/customer/bindings`, `/customer/bindings/:id/unbind`)
  are shared with the demo router (`mode: 'production'`), drive only non-simulated adapters and
  pass the connection context to the adapter. Platform-admin "support mode" on customer routes is
  off unless `V2_ALLOW_ADMIN_SUPPORT_MODE=true`.
- Platform-admin onboarding (`src/production/provisioning.*`), all under `/api/v2/admin`:
  `POST /companies`, `POST /companies/:id/connections` (encrypts the password, tests login),
  `PUT .../connections/:id/secret` (rotate), `POST .../test`, `GET .../external-stores`,
  `POST .../stores` (map a ZKONG store to a local store), `POST .../import` (products and bound
  labels, optional `maxPages`), `GET .../connections` (secret-free list) and
  `PUT .../connections/:id/credentials` (account, baseUrl, optional password; a blank password keeps
  the stored one; re-tests the login and audits as `credentials_updated`), `POST /companies/:id/reconcile`.
  Responses never include secrets; changes are audited in `esl_connection_audit_logs`.
- Registering new ECL providers: `GET /admin/adapters` lists installed real adapters and
  `POST /admin/providers {code, displayName, adapterKey}` creates the provider row (capabilities
  come from the adapter; unknown adapters are refused with `ADAPTER_NOT_INSTALLED`, duplicates with
  `PROVIDER_ALREADY_EXISTS`). `PATCH /admin/providers/:id` enables or disables it. A new vendor
  still needs its adapter coded and added to `production-registry.js`
  (see `PROVIDER_ONBOARDING_TEMPLATE.md`); the API cannot install code.
- Admin UI: Angular "Conexiones de proveedor" (`/#/admin/provider-connections`) is the credential
  maintenance screen (like V1 provider settings): company, connections list, account / base URL /
  password (never shown; blank keeps the stored one), test, discovery, mapping, import, reconcile.
- Credentials: `esl_connections.secret_ciphertext` (AES-256-GCM, key `V2_SECRET_ENCRYPTION_KEY`,
  AAD = connection id, `secret_ref = db:aes-256-gcm:v1`). CLI alternative:
  `ZKONG_ACCOUNT=... ZKONG_PASSWORD=... npm run zkong:connect -- <companyId> "<name>"`.
  Key rotation: set the new key in `V2_SECRET_ENCRYPTION_KEY`, keep the old one in
  `V2_SECRET_ENCRYPTION_KEY_PREVIOUS`, run `npm run secrets:rotate`, then drop the previous key.
- Reconciliation: bind/unbind calls that end in `OPERATION_OUTCOME_UNKNOWN` are compared with the
  provider state (`listLabels`) by `src/production/reconciliation.service.js`: confirmed, released,
  or left `unresolved` for manual review. A worker runs it every `V2_RECONCILE_INTERVAL_MS`
  (default 300000, `0` disables) and the admin endpoint triggers it on demand.
- Operations: CORS is open to every origin by default (bearer-token auth, no cookies); `V2_CORS_ORIGINS`
  (comma-separated exact origins) restricts it,
  `GET /api/v2/metrics` (Prometheus text, requires `Authorization: Bearer $V2_METRICS_TOKEN`, 404
  when unset), `V2_ALLOW_ADMIN_SUPPORT_MODE`.
- Tests: `npm test` (unit, strict fakes) plus `test/postgres-integration.test.js`, which runs when
  `V2_TEST_DATABASE_URL` points to a disposable PostgreSQL (it creates and drops its own schema).
  Read-only production preflight:
  `npm run zkong:e2e -- <companyCode> --preflight-only`.
  Live check against real ZKONG and the configured DB:
  `npm run zkong:e2e -- <companyCode> <labelCode> <productSku>`
  (bind, unbind, duplicate-bind rejection and exact state restoration; the preflight does not
  import or mutate provider/business data).
- Excel/CSV import (V1 parity), admin only, raw binary body (`express.raw`, 10 MB, no multer):
  `GET /admin/import-template?kind=products|labels` downloads an `.xlsx` template and
  `POST /admin/companies/:id/connections/:id/import-file/{products|labels}?storeId=<uuid>&commit=true|false&sync=true|false`.
  `commit=false` (default) is a preview that writes nothing; `commit=true` creates/updates rows,
  skips unchanged ones and (products, `sync` default true) publishes to the vendor through
  `adapter.publishProducts` in batches of 100, recording the product fingerprint so later binds skip
  the republish. Parsing/validation lives in `src/production/spreadsheet-import.js` (Spanish and
  English headers, row errors such as `PRICE_INVALID`, file errors `IMPORT_FILE_*`); the row cap is
  `V2_IMPORT_MAX_ROWS` (default 5000). Labels are only registered locally as `available`; they must
  already exist in the ZKONG account. Audited as `products_file_imported` / `labels_file_imported`.
  Admin UI: "Importar Excel" (`/#/admin/import`): store, type, drag-and-drop, preview, confirm.
- Known gaps: the outbox is opt-in and covers bind/unbind rather than general bulk jobs; ZKONG
  assignment is limited to the documented contracts above; media upload is implemented but has
  not been exercised live. V1 data is imported per store through the import endpoint rather
  than a bulk migration script.

### Bind latency: local-first reads (V1 pattern)
Like V1, the portals read catalog, labels and bindings from the local database (RDS), never from
the ZKONG API. The bind path only calls the vendor for what must change:
- `executeBind` (`src/demo/simulator-bindings.js`) skips `publishProduct` when the product's
  fingerprint (`src/production/product-fingerprint.js`, sha256 of the published fields + external
  store) matches `esl_resource_mappings.metadata.fingerprint` for that connection; otherwise it
  publishes and stores the new fingerprint. If a skipped publish is followed by a definitive bind
  rejection, it publishes once and retries the bind.
- `importStore` and price updates record the fingerprint when the ZKONG item code equals the
  product's external id, so imported products bind without republishing.
- The tag refresh runs in the background. A typical bind is one ZKONG call plus local queries;
  run the API in the same AWS region as RDS to keep the database share negligible.


## Price updates
`PUT /admin/companies/:companyId/products/:productId/price` `{price}` saves the price, republishes the item
(`batchImportItem` upsert) and forces a redraw of the bound labels (`updateForceByBarCodes`). The DB write comes
first; if the provider call fails the response reports `providerSync: failed|refresh_failed` with the error code and
the same call can be repeated (it is idempotent). Live-validated on a physical label (change, verify at ZKONG,
restore). Only admin access exists today; there is no customer-facing price edit or bulk price import.

## Templates and media
`esl_templates` (migration 008) mirrors the provider's template catalogue per mapped store:
`POST …/connections/:cid/templates/sync` `{storeId}` upserts and disables vanished templates; `GET /admin/companies/:id/templates`.
Live-validated (Aldana 6 templates, Damas 4). Assignment uses `bindMulti` only for scene 4 and one
canonical product; other scenes and multiproduct templates remain unsupported.
The adapter has an unexposed multiproduct command for 2–10 ordered items, but V2 does not yet
persist or operate combos end to end. Store import fails with `PROVIDER_MULTIPRODUCT_UNSUPPORTED`
before making changes when a remote combo is detected; single-binding reconciliation leaves a
remote combo unresolved. These safeguards do not make other single-label actions safe for a
previously imported combo: do not unbind or reassign it through V2. No live combo test was run.
`esl_media` (migration 009) records product-image uploads: `POST …/connections/:cid/media/product-image`
`{storeId, barCode, picNum?, contentType, dataBase64}` accepts only PNG/JPEG (checked by magic bytes, ≤512 KB),
forwards multipart to ZKONG `/zk/itemPic/uploadItemPic` and stores only the returned path, hash and size;
`GET /admin/companies/:id/media`. Covered by unit and real-PostgreSQL tests; **not exercised live** because the
upload mutates a real product's picture at ZKONG and cannot be undone. Video/LCD content is not ported.

## Access points (read-only, live-validated)
`esl_access_points` (migration 007) mirrors the provider's gateways per mapped store. Admin API:
`POST /admin/companies/:id/connections/:cid/access-points/sync` `{storeId}` upserts by MAC and marks vanished
ones offline; `GET /admin/companies/:id/access-points?storeId=` lists them. Requires the `accessPoints`
capability on both the provider row and the adapter. Validated live against ZKONG (Aldana `base1` online, Damas `Damas1` offline). Assignment is limited
to the documented `bindItemPriceTag/1` payload with a validated MAC and still requires a physical pilot.

## Durable outbox (opt-in)
With `V2_ASYNC_OPERATIONS=true`, bind/unbind reserve the binding and insert an `esl_outbox` row in one
transaction and return `OPERATION_QUEUED`. A worker (`V2_OUTBOX_INTERVAL_MS`, default 2000) claims rows with
`FOR UPDATE SKIP LOCKED` and a lease. Delivery is **at-most-once**: only pre-send retryable failures (HTTP 429)
are retried with exponential backoff (max 5 attempts, then `dead`); timeouts, 5xx and expired leases are never
replayed and go to reconciliation as unknown outcomes. A per-connection circuit breaker (3 failures, 30 s)
defers rows without consuming attempts. Events feed `esl_v2_outbox_events_total`. Live-validated against ZKONG
(20/20 e2e steps in async mode). Default remains synchronous.

## ZKONG capability boundary
The real ZKONG adapter and its supported production operations are described above and have been
implemented. This is not full V1 feature parity: assignment remains limited to the documented
single-product/MAC contracts, while LCD/video and other unported operations remain unavailable.
V2 uses its own credentials and database; it
does not bridge V1 credentials or migrate V1 business records. Keep capabilities disabled until
the corresponding adapter operation is implemented and tested.
