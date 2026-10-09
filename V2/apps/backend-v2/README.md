# backend-v2

Node.js backend for ESL CRM V2.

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
- The data layer uses `pg`, not an ORM. Existing `DATABASE_URL` configuration remains supported. Alternatively, configure `V2_DB_HOST`, `V2_DB_PORT`, `V2_DB_NAME`, `V2_DB_USER`, and `V2_DB_PASSWORD` as separate fields; do not configure both sources.
- For AWS RDS, use `V2_DB_SSL_MODE=verify-full` and `V2_DB_SSL_CA=infrastructure/db/certs/global-bundle.pem` with the official AWS RDS CA bundle. Server certificates and hostnames are verified; disabling certificate validation is not supported.
- `V2_DB_SCHEMA=esl_v2` isolates all unqualified V2 SQL in a dedicated schema. Without it, PostgreSQL's existing default search path remains unchanged.
- `npm run db:check` tests connectivity without modifying the database. `npm run db:init` initializes an empty dedicated schema, the provider catalog, and authentication/audit tables in a transaction, without demo data. It refuses to upgrade a non-empty schema; existing V2 schemas require reviewed versioned migrations.
- `docker-compose.rds.yml` runs only the API against external PostgreSQL with demo mode disabled. Select it through `COMPOSE_FILE=docker-compose.rds.yml` in ignored `V2/.env`; the original Compose file still supports the isolated local PostgreSQL stack. See the [Windows startup manual](../../docs/LEVANTAR-V2.md) for configuration and commands.
- `GET /api/v2/health` is the initial liveness endpoint.
- `POST /api/v2/auth/login` issues an HS256 JWT; `GET /api/v2/auth/me` returns the current profile.
- Admin routes require `platform_admin`; Customer routes require `customer` and scope every query to the company in the current active user record.
- In the local simulator, platform admins may use the Customer portal in support mode only after selecting an active company. Customer endpoints require an explicit company scope for admins, continue to derive Customer scope from the signed-in account, and record admin-scoped reads and mutations in `platform_admin_customer_access_logs`.
- Apply `infrastructure/db/migrations/004_platform_admin_customer_access_audit.sql` after `003_add_v2_authentication.sql` before enabling Admin support on an existing V2 demo database. Keep `V2_DEMO_MODE=false` outside local simulator environments.
- The platform admin is bootstrapped idempotently from `V2_BOOTSTRAP_ADMIN_EMAIL` and `V2_BOOTSTRAP_ADMIN_PASSWORD` after database migrations; the password is stored as a bcrypt hash. Configure the password as a deployment secret and never commit it. Bootstrap does not reset an existing account's password; the migrated `app_users` row preserves the account and hash.
- With `V2_DEMO_MODE=true`, authenticated local `/api/v2/admin/*` and `/api/v2/customer/*` routes expose the simulator catalog, demo inventory, label routing, binding, and unbinding workflows.
- The simulator has no production use and must remain disabled outside local development. Compose binds the service to loopback.
- Local Admin and demo Customer credentials are configured through ignored `V2/.env` variables. V2 accounts are new; no V1 users or passwords are imported.
