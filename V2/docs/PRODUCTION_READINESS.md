# V2 Production Readiness

Historical checklist: 2026-10-23. For the later deployment evidence and current
priorities, see [V2 continuity](./PENDIENTES_Y_CONTINUIDAD_2026-10-31.md).
In particular, migrations 011–022 were subsequently applied to RDS; the older
migration instructions below are retained as historical context, not a request
to rerun them.

## Launch scope

The current production implementation supports the real ZKONG adapter for authentication,
preflight, product publication, binding and unbinding, plus provider discovery and reconciliation
as documented in [ARCHITECTURE.md](./ARCHITECTURE.md). The demo adapters are not real providers.
A second real manufacturer is outside the initial launch scope. Later code includes limited
template/access-point assignment capabilities, which still require an authorized physical pilot;
see [V2 continuity](./PENDIENTES_Y_CONTINUIDAD_2026-10-31.md).

The October 22 implementation log records 130 backend tests passing, including PostgreSQL
integration tests against an isolated temporary schema on RDS; production admin flows and builds
were also checked. It records that a full customer-portal flow could not be certified because no
active customer test account was available. These results are useful evidence, but are not a
substitute for the launch gates below.

## Required before production rollout

- [ ] Set `V2_DEMO_MODE=false`; confirm the production registry is serving real-provider routes and
  demo routes are unavailable.
- [ ] Set `V2_CORS_ORIGINS` to the exact deployed portal origins. Do not rely on the open-by-default
  behavior when the setting is empty.
- [ ] Keep `V2_ALLOW_ADMIN_SUPPORT_MODE=false` unless support access is explicitly approved, audited
  and covered by an operator procedure. Confirm the actual environment, not only Compose defaults.
- [ ] Decide whether the launch uses synchronous bind/unbind or `V2_ASYNC_OPERATIONS=true`. If using
  the outbox, confirm worker health, queue alerts, dead-letter handling and operator reconciliation.
- [x] Migration 011 applied to RDS.
- [ ] Verify the deployed backend version, shared company-store mappings and worker processing. Product mappings are store-scoped and synchronization uses durable per-target jobs. See [multiprovider operations](./MULTIPROVIDER_OPERATIONS.md).
- [ ] Run an end-to-end customer pilot with an active customer account and physical labels: login,
  inventory, bind, unbind, unknown provider outcome and reconciliation. Record the result and leave
  the labels in the agreed state.
- [ ] Verify alert delivery for API readiness, provider failures/latency, unresolved operations and
  queue health. Confirm the on-call owner and recovery steps.
- [ ] Perform a database backup restoration exercise and document deployment rollback. Do not treat
  application rollback as permission to reverse or recreate database migrations.
- [ ] Before replacing the backend, run `npm run db:assert-current` from the backend in the release
  image with the production database configuration. It fails on pending or changed tracked migrations
  (011 onward), missing history, or applied migrations absent from the release; it never applies them.
  Future migrations must also be added to the manual migration procedure before they can be applied.
- [ ] Verify secret handling in the deployment: strong JWT and encryption keys, restricted access,
  tested key rotation, no secrets in logs, and metrics protected by `V2_METRICS_TOKEN`.
- [ ] Confirm the provider connection, store mappings, enabled capabilities and customer company
  scope against the launch checklist; test both authorized and cross-tenant-denied access.

## Evidence and sign-off

Record the release version, environment, test account owner, provider/store scope, test results,
backup-restore result, rollback owner and unresolved risks. A pilot sign-off should identify the
business owner and technical on-call contact. Keep the initial rollout limited to the certified
ZKONG capabilities until additional provider adapters complete their own certification.