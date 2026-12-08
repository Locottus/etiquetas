# backend-v2

Node.js backend for ESL CRM V2.

Current audit and RDS deployment evidence: [Multiprovider audit](../../docs/AUDITORIA_MULTIPROVEEDOR_2026-10-31.md). The optional administrative email API is documented in [Email API](../../docs/EMAIL_API.md). Business notifications, AWS configuration, security boundaries and validation status are documented in [AWS notifications](../../docs/NOTIFICACIONES_AWS.md). Email and notifications remain disabled by default.

## AI assistant implementation status

The assistant backend is implemented and remains marked experimental. It is
disabled by default and is exposed only when
`V2_AI_ASSISTANT_EXPERIMENTAL=true`. Enabling the feature flag publishes the UI
and administrative routes, but requests still require the DeepSeek provider,
platform budget and company entitlement to be enabled.
Migration 020 must not be applied to an existing database without the normal
backup, downtime, and deployment review.

On 2026-11-22, migration 020 was applied to the configured `esl_v2` RDS
schema and its checksum was verified. A pre-migration schema dump was restored
successfully into an isolated PostgreSQL 18 instance. The existing backend was
not deployed with these changes. Initial disabled settings were subsequently
recorded: a provisional USD 20 monthly platform limit, a USD 5 monthly limit
for each existing company, a configurable support contact, and DeepSeek peak
token prices for provider and commercial estimates.

On 2026-11-25, a dedicated DeepSeek key was stored in `ai_provider_configs` on
the configured `esl_v2` RDS schema through the AI administration service. The
key is AES-256-GCM encrypted, bound to `ai-provider:deepseek`, and never exposed
by the provider API. A real provider smoke test completed successfully. The
provider, global budget, and all active company entitlements were enabled in
RDS for the local RDS-backed runtime; the inactive QA company remained disabled.
New companies do not yet receive an entitlement automatically. This enables the
local deployment only and does not certify that the matching build has been
published to the public Fast-Price portals.

The Docker RDS and local Compose files forward
`V2_AI_ASSISTANT_EXPERIMENTAL` to the backend. The example environment keeps it
disabled. Production rollout still requires approval of privacy, retention,
budgets, DeepSeek prices and customer accounts, plus public deployment and
end-to-end browser verification.

The experimental administrator chat supports platform-wide aggregate operational
health and explicitly selected, audited company support. Support can look up an
operation by UUID or exact correlation ID within that company and receives only the administrator API's
safe fields, never raw messages or payloads. Customer chats can consult their
company's aggregate product synchronization status but cannot read operation
logs. Responses are advisory and do not prove physical label updates.

The isolated PostgreSQL tests use `V2_TEST_DATABASE_URL` and a simulated
provider. The global and company limits are estimated in USD using separately
configured provider and commercial prices. The provider connection test also
reserves and charges the global budget. A dedicated provider key and reconciliation
against the provider invoice are necessary because local estimates cannot
guarantee the invoice amount.
The initial peak rates are conservative estimates, not the actual off-peak
prices: they can overstate both provider and company consumption. Review the
provider's current prices before enabling the assistant and whenever prices
change; matching provider and commercial rates does not make the estimates
equal to the invoice.

Administrators can list pending requests through `GET /api/v2/admin/ai/requests/uncertain`.
Only `unknown` requests can be resolved through
`POST /api/v2/admin/ai/requests/:requestId/reconcile`, supplying
`promptTokens`, `cachedPromptTokens`, `completionTokens` and an evidence-based
`reason`. The operation charges the confirmed totals to the original period,
releases the reservation and audits the actor. Do not enter zero without evidence
that there was no charge. Requests left in `reserved` after a crash require
offline recovery before reconciliation:

1. Stop **all** Fast-Price V2 API and worker instances across every host, prevent
   restarts and confirm no AI requests are still running. The database session
   check cannot prove that disconnected processes will not reconnect.
2. With trusted database access, identify the request and an active platform
   administrator, and record evidence of why the request was abandoned. Run
   `npm run ai:recover-reserved -- <request-uuid> <admin-uuid> "<evidence>" --confirm-all-ai-writers-stopped`.
   The command requires an explicit confirmation, rejects visible V2 sessions,
   verifies the administrator and records an audit event. The operator supplies
   the actor ID; operating-system access to this command must be restricted.
3. This changes `reserved` to `unknown` without releasing any budget. Restart
   the matching backend and reconcile only after verifying the provider's usage.
   Never assume a process crash means the provider did not charge.

Conversation content has no automatic expiry by decision of the product owner.
Deleting a conversation removes its messages immediately while retaining usage
and audit records; deletion is refused while a request is in progress. Backups
have their own lifecycle and may still contain deleted content. Stop all writers
before rotating encryption keys; the existing `secrets:rotate` command now also
rotates AI messages. Keep the previous key until every rotation has succeeded.

## Responsibilities
- Neutral provider API endpoints.
- Multiple active provider connections per company.
- Provider resolution from the persisted label connection for label-scoped operations.
- Authorized explicit connection selection for provider discovery/import operations.
- Adapter registry and dispatcher.
- Idempotent operation orchestration and logging.
- RBAC and tenant isolation.

## Planned modules
- `src/modules/companies`
- `src/modules/provider-catalog`
- `src/modules/provider-connections`
- `src/modules/provider-dispatcher`
- `src/modules/provider-operations`
- `src/modules/stores`
- `src/modules/products`
- `src/modules/labels`
- `src/modules/templates`
- `src/modules/access-points`
- `src/modules/media`
- `src/adapters/zkong`

## Company onboarding
- Company creation is provider-neutral and succeeds without an ESL connection.
- Provider connections are child resources under the company and are created independently through idempotent commands.
- An optional onboarding command may request several connections, but backend persists a resumable workflow and returns one result per connection; it is not a distributed transaction against provider APIs.
- A failed connection test leaves that connection in `action_required` or `draft` and never rolls back the company or another successful connection.
- There is no `company.providerId` or implicit default provider. All later routing follows the persisted label connection.
- Authorization verifies platform/company scope for every connection operation.

## Dispatch rules
- `bind`, `unbind`, `refresh`, template assignment, and label status use the label's `connectionId`.
- The product remains canonical and provider-neutral; its external mapping is resolved or created in that connection.
- DTOs may include `connectionId` as read-only context. Mutation endpoints must reject or ignore attempts to override the label connection.
- Connection administration and inventory discovery require an explicit authorized `connectionId` path/query parameter.
- Adapter clients, authentication, payload mappers, and native error codes stay under the adapter boundary.

## ZKONG migration
Port the existing Python RSA login to `src/adapters/zkong/zkong-auth.js` using built-in `node:crypto` with DER/SPKI and PKCS#1 v1.5 padding. Run Python/Node contract and live parity tests before disabling the bridge. Cache sessions by `connectionId`, never globally.

## Quality baseline
- Contract tests per provider adapter.
- Integration tests for company isolation, label routing, forged connection rejection, and two simultaneous providers.
- Reconciliation tests for provider success followed by local transaction failure and ambiguous timeouts.
- Company onboarding tests for zero, one, many, duplicate-provider connections, and partial provider failure.
- Problem+json errors and correlation IDs.

## Current implementation
- `npm install` installs the backend and its local V2 packages.
- `npm test` runs the API HTTP tests.
- `npm start` starts the API on port `5000` by default; set `PORT` to override it.
- Node.js 24 is required for local commands. `npm start`, `npm run dev`, and database commands load `V2/.env` when present; injected environment variables take precedence.
- The data layer uses `pg` for transactional orchestration and Prisma with the `pg` adapter for provisioning and secret storage. Existing `DATABASE_URL` configuration remains supported. Alternatively, configure `V2_DB_HOST`, `V2_DB_PORT`, `V2_DB_NAME`, `V2_DB_USER`, and `V2_DB_PASSWORD` as separate fields; do not configure both sources.
- For AWS RDS, use `V2_DB_SSL_MODE=verify-full` and `V2_DB_SSL_CA=infrastructure/db/certs/global-bundle.pem` with the official AWS RDS CA bundle. Server certificates and hostnames are verified; disabling certificate validation is not supported.
- `V2_DB_SCHEMA=esl_v2` isolates all unqualified V2 SQL in a dedicated schema. Without it, PostgreSQL's existing default search path remains unchanged.
- `npm run db:check` tests connectivity without modifying the database. `npm run db:init` initializes an empty dedicated schema, the provider catalog, and authentication/audit tables in a transaction, without demo data. It refuses to upgrade a non-empty schema; existing V2 schemas require reviewed versioned migrations.
- `docker-compose.rds.yml` runs only the API against external PostgreSQL with demo mode disabled. Select it through `COMPOSE_FILE=docker-compose.rds.yml` in ignored `V2/.env`; the original Compose file still supports the isolated local PostgreSQL stack. See the [Windows startup manual](../../docs/LEVANTAR-V2.md) for configuration and commands.
- `GET /api/v2` (also `/api/v2/`) is a public metadata endpoint matching the V1 response envelope: `{ "success": true, "data": { "name": "esl-backend-v2", "version": "0.1.0" }, "requestId": "..." }`. The version comes from `package.json`; `requestId` matches the `x-correlation-id` response header. It does not require authentication or a database connection.
- `GET /api/v2/health` is the initial liveness endpoint.
- `POST /api/v2/auth/login` issues an HS256 JWT; `GET /api/v2/auth/me` returns the current profile.
- Admin routes require `platform_admin`; Customer routes require `customer` and scope every query to the company in the current active user record.
- In the local simulator, platform admins may use the Customer portal in support mode only after selecting an active company. Customer endpoints require an explicit company scope for admins, continue to derive Customer scope from the signed-in account, and record admin-scoped reads and mutations in `platform_admin_customer_access_logs`.
- Apply `infrastructure/db/migrations/004_platform_admin_customer_access_audit.sql` after `003_add_v2_authentication.sql` before enabling Admin support on an existing V2 demo database. Keep `V2_DEMO_MODE=false` outside local simulator environments.
- The platform admin is bootstrapped idempotently from `V2_BOOTSTRAP_ADMIN_EMAIL` and `V2_BOOTSTRAP_ADMIN_PASSWORD` after database migrations; the password is stored as a bcrypt hash. Configure the password as a deployment secret and never commit it. Bootstrap does not reset an existing account's password; the migrated `app_users` row preserves the account and hash.
- With `V2_DEMO_MODE=true`, authenticated local `/api/v2/admin/*` and `/api/v2/customer/*` routes expose the simulator catalog, demo inventory, label routing, binding, and unbinding workflows.
- Platform admins can inspect operation history through `GET /api/v2/admin/operations` with bounded pagination, server-side status/company/provider/date/search filters and an allowlisted sort order. `GET /filters` supplies active company and provider options, `GET /:operationId` returns a redacted detail DTO, and `GET /queue-health` reports outbox state and worker heartbeat when asynchronous operations are configured. `POST /:operationId/reconcile` only reconciles eligible ambiguous bind/unbind operations against provider state; it never replays them.
- The simulator has no production use and must remain disabled outside local development. Compose binds the service to loopback.
- Local Admin and demo Customer credentials are configured through ignored `V2/.env` variables. V2 accounts are new; no V1 users or passwords are imported.

## User administration and passwords

### Emergency administrator recovery

With authorized database access, `npm run admin:reset-password -- <email>` resets
an existing active platform administrator using the database configured in
`V2/.env`. Supply the new password through standard input, never a command-line
argument or a committed file. This is a local maintenance command, not an HTTP
endpoint. It does not create accounts, enable inactive users, or promote customers.
It uses the regular password validation and hashing, revokes previous sessions,
and verifies the stored hash before committing the transaction.

On Windows, from `V2/apps/backend-v2`, enter the password without echoing it:

```powershell
$secure = Read-Host 'New administrator password' -AsSecureString
$credential = New-Object System.Management.Automation.PSCredential('recovery', $secure)
try {
  $credential.GetNetworkCredential().Password | node.exe --env-file-if-exists=..\..\.env scripts\reset-admin-password.js herlich@gmail.com
} finally {
  Remove-Variable secure, credential
}
```

Confirm the target database and schema before running; for RDS retain
`V2_DB_SSL_MODE=verify-full` and the official AWS CA configuration. No API server
needs to be started for this command.

These authenticated endpoints are available with demo mode disabled:

| Method | Endpoint | Permission | Body / response |
| --- | --- | --- | --- |
| GET | `/api/v2/admin/users?offset=0` | `platform_admin` | `{ users, hasMore }`, 50 users per page, ordered by creation date and ID |
| GET | `/api/v2/admin/users/companies` | `platform_admin` | `{ companies }`, active companies for customer assignment |
| POST | `/api/v2/admin/users` | `platform_admin` | `{ email, displayName, role, companyId, password }`; returns `201` with `{ user }` |
| PATCH | `/api/v2/admin/users/:userId/password` | `platform_admin` | `{ newPassword }`; returns `204` |
| PATCH | `/api/v2/auth/password` | Any authenticated V2 user | `{ currentPassword, newPassword }`; returns `204`; target is always the signed-in account |

- Roles are `platform_admin` or `customer`. Customers require an existing active company UUID; platform administrators require `companyId: null` (or omitted).
- Emails are normalized and case-insensitively unique; duplicates return `409`. Invalid input returns `400`; an unknown reset target returns `404`; customers cannot administer users (`403`).
- New passwords require at least 12 characters and at most 72 UTF-8 bytes to prevent bcrypt truncation. They are hashed with bcrypt; no API returns password hashes or passwords.
- Password changes increment `token_version`, revoking all existing JWT sessions for that user, including the current session. The user must sign in again. Legacy tokens without a version remain valid only while the account version is zero.
- Apply [migration 005](../../infrastructure/db/migrations/005_user_password_sessions.sql) before deploying this release to an existing V2 database. Fresh `db:init` installations include the column. Do not recreate existing tables.
- The administrator's **Users** view provides creation, paginated listing, password resets and own-password changes with confirmation. Bootstrap never overwrites a password changed through these endpoints; changing `.env` alone is not a password reset.
