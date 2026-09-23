# Provider Onboarding Template (from API Manual)

Use this template when integrating a new ESL provider.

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
