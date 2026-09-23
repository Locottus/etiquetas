# security

Security baseline for ESL CRM V2.

## Controls
- OWASP API Security Top 10 baseline, including object-level authorization and resource-consumption limits.
- Secrets managed server-side with rotation support.
- Outbound allowlist for provider base URLs.
- RBAC and tenant isolation checks per request.
- Object-level authorization for every `connectionId`, label, product, store, and binding.
- Label-scoped mutation routing from persisted `label.connectionId`; reject forged provider/connection overrides.
- Per-connection secret envelopes or vault references; no global shared credential fallback.
- Audit logging for connection and secret lifecycle events.
