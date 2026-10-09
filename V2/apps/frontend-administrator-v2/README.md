# frontend-administrator-v2

Admin CRM UI for ESL provider lifecycle by company.

## Core features
- Multiple company-scoped provider connections, including multiple accounts of one manufacturer.
- Dynamic provider configuration forms from JSON schema.
- Connection test, preflight, activate/deactivate, secret rotation.
- Global label inventory assignment to company, store, and provider connection.
- Store/resource mappings, provider capacity, connection health, and operation audit.
- Capability-aware controls for operations.

## Provider administration
The UI separates two concepts:

1. **Provider catalog** (`SUPER_ADMIN`): lists certified adapter types installed in the backend, such as ZKONG. A provider can be enabled, disabled, versioned, and inspected, but executable controller code cannot be uploaded from the browser.
2. **Company connections** (`SUPER_ADMIN` or authorized company admin): creates one or more accounts for an enabled provider and assigns labels/stores to each connection.

## Create company with ESL providers
The company wizard supports provider enrollment as an optional, repeatable step:

1. creates the company and its administrator independently;
2. creates local stores, if supplied;
3. allows selecting zero, one, or many enabled providers;
4. allows adding multiple named connections for the same provider;
5. renders each connection form from the provider schemas;
6. saves and tests each connection independently;
7. maps stores and assigns/imports labels only for connections that reach `active`.

A company is valid with no ESL connection and can add providers later. Provider setup is a resumable onboarding checklist, not one atomic browser transaction. Failure in one connection does not delete the company or roll back successful connections; the summary shows `active`, `action_required`, or `draft` for every requested connection.

The company detail page includes a **Provider connections** tab with `Add connection`, `Test`, `Activate`, `Rotate secret`, `Deactivate`, and impact/reconciliation actions. The company list shows provider badges and counts for active, degraded, and pending connections without treating one provider as the company's default.

### Add provider type
The `/providers/catalog/new` wizard captures display name, stable provider code, installed `adapterKey`, adapter version, non-secret JSON Schema, secret field schema, capabilities, documentation URL, and outbound hosts. Saving is allowed only when backend confirms that the adapter is installed and its contract tests/certification status are valid.

Adding a manufacturer therefore requires a backend adapter deployment first. The frontend registers metadata for that installed adapter; it never accepts JavaScript, controller source, arbitrary module paths, or arbitrary base URLs.

### Add company connection
The `/companies/:companyId/provider-connections/new` wizard:

1. selects an enabled provider from the catalog;
2. renders non-secret and secret fields from its schemas;
3. saves secrets directly to the backend/vault without reading them back;
4. runs connection test and capability preflight;
5. maps provider stores to local stores;
6. activates the connection;
7. imports or assigns labels to that connection.

Connections start in `draft`, then move through `testing` and `ready` to `active`. Failed tests remain editable and cannot receive labels. Secret fields display only `configured/not configured`, never their current value.

### ZKONG default
ZKONG is preloaded in the provider catalog with `adapterKey: zkong`, EU base URL `https://esl-eu.zkong.com`, language `en`, request timeout `25000 ms`, and authentication cache TTL `600000 ms`. The connection form requires only account and password by default; advanced users may select an administrator-approved endpoint profile. No default credential is included.

## UX baseline
- Single source of company context.
- Cancellation of stale requests on company switch.
- No hardcoded provider-specific UI paths.
- Provider is a required inventory filter and visible attribute, not a separate duplicated product/label module.
- Destructive connection deactivation shows impacted labels, pending operations, and bindings.
- Label reassignment is a guided unbind/reconcile/remap workflow; direct connection edits are not offered.

## Current implementation
- The **Users** section works without demo mode: create platform administrators or customers assigned to an active company, list users with pagination, reset a selected user's password, and change your own password after verifying the current password.
- Password forms require confirmation and enforce the backend policy (12 characters minimum, 72 UTF-8 bytes maximum). Successful changes revoke all sessions for the target user; changing your own password signs you out. Errors from the API are displayed, and password fields are cleared after successful mutations.
- Customer creation is unavailable until an active company exists; the form never creates or assumes a demo company.
- Existing deployments require `infrastructure/db/migrations/005_user_password_sessions.sql` before using this backend release.
- Standalone Angular 21 application with responsive administrator navigation.
- Login is restricted to the V2 `platform_admin` role; the signed JWT stays in tab-scoped `sessionStorage` and is cleared on 401 or sign-out.
- Overview checks the live V2 API and PostgreSQL readiness endpoints.
- Company, provider, connection, and operations views show explicit empty states until their authorized APIs are implemented.
- In local demo mode, the provider catalog can enable/disable the simulated adapters and label routing can move unbound labels between the company's provider connections.
- Run `npm install`, `npm test`, and `npm run build` from this folder. Development server: `http://localhost:4202`; `/api` is proxied to the local V2 backend on port `5002`.
