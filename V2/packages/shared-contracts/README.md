# shared-contracts

Canonical DTOs, schemas, and error codes for ESL CRM V2.

## Scope
- Provider context contract.
- Operation request/response contract.
- Capability model.
- Problem+json code catalog.

## Routing contracts
- `LabelSummary` includes read-only `providerCode`, `providerDisplayName`, `connectionId`, and effective capabilities.
- `BindRequest` contains `productId`, `labelIds`, optional `templateId`, and `idempotencyKey`; it does not accept provider credentials, provider code, or a destination connection override.
- `BindingSummary` includes `productId`, `labelId`, `connectionId`, provider display metadata, normalized status, and last operation.
- Discovery/import contracts accept an explicit authorized `connectionId` because no label exists yet to determine routing.
- Batch responses have a parent operation and connection-scoped child results to represent partial success across providers.

## Company onboarding contracts
- `CreateCompanyRequest` contains company data and may contain an optional `providerConnections[]` collection.
- Every requested connection contains `providerId`, a company-unique `name`, non-secret config, and write-only secret input; multiple entries may reference the same provider.
- `CreateCompanyResponse` returns the company plus one status/result per requested connection. Secret values are never echoed.
- Omitting or failing all provider connections still leaves a valid company that can resume onboarding later.
- Retrying uses an idempotency key for the company and a stable client request key per connection to prevent duplicates.

## Canonical errors
At minimum: `PROVIDER_CONNECTION_INACTIVE`, `PROVIDER_CONNECTION_NAME_CONFLICT`, `PROVIDER_NOT_ENABLED`, `CAPABILITY_NOT_SUPPORTED`, `LABEL_CONNECTION_MISMATCH`, `STORE_MAPPING_MISSING`, `PRODUCT_PUBLICATION_FAILED`, `PROVIDER_AUTH_FAILED`, `PROVIDER_RATE_LIMITED`, and `PROVIDER_UNAVAILABLE`. Native provider codes remain in redacted server logs only.

The initial package exports the canonical provider error types and an RFC 9457 Problem Details factory. Run its tests with `npm test`.
