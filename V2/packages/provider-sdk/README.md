
The initial implementation exports a registry keyed by stable `adapterKey` and rejects duplicate or missing adapters. Run its tests with `npm install` followed by `npm test`.
# provider-sdk

SDK and scaffolding templates for onboarding new ESL providers.

## Includes
- Adapter interface contract.
- Mapping guidelines (provider API to canonical model).
- Error normalization conventions.
- Test harness for provider contract compliance.

## Adapter boundary
Each adapter receives an immutable execution context containing `companyId`, `connectionId`, provider config, a secret handle, correlation/idempotency IDs, and effective capabilities. It returns canonical DTOs and normalized errors. Adapters never query tenant data directly and never expose native payloads to public controllers.

The minimum capability interface covers authentication/preflight, stores, products, labels, bindings, refresh, templates, access points, media, and reconciliation. Unsupported methods return canonical `CAPABILITY_NOT_SUPPORTED`; optional capabilities are never guessed.

ZKONG is the reference adapter migrated from V1. New manufacturers are added as separate adapter packages/controllers behind the registry, without branching on provider codes in domain services or frontends.
