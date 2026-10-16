
# provider-sdk

Registry and capability primitives for onboarding ESL adapters. Run `npm test` after dependencies
are available.

## Includes
- Adapter interface contract.
- Registry keyed by stable `adapterKey`, rejecting duplicate keys and missing adapters.
- `effectiveCapabilities(adapter, providerCapabilities, overrides)`: adapter/provider permission
  intersection, with connection overrides allowed to deny but never elevate capabilities.
- Registration checks: enabled `products`, `bindings`, and `unbinding` require `publishProduct`,
  `bindLabel`, and `unbindLabel` respectively. Disabled capabilities may omit those functions.

## Adapter boundary
Adapters never query tenant data directly and must not expose native payloads to public controllers.
The current backend passes simulator operation context with company, connection, store, canonical
product/label and idempotency key. Registry descriptors may declare `simulated`, `configSchema`,
and `secretSchema`; onboarding uses server-installed metadata rather than client-supplied schemas.
Registration snapshots/freeze capabilities, but does not certify the entire provider contract or
validate config/secrets against those schemas.

Authentication/preflight, discovery/import, refresh, templates, access points, media, reconciliation,
secret handles, and complete contract certification remain production targets. Capability names
are booleans; unsupported operations must be denied before invocation rather than guessed.

V2 currently installs only simulators (including the `zkong` key); V1 has not been migrated into
a real V2 adapter. Production manufacturers must be added as separately certified installed adapter
packages behind the registry, not as browser-defined endpoints or provider-specific domain branches.
