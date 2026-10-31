'use strict';

async function assertRuntimeSchema(database) {
  const row = (await database.query(`SELECT
    to_regclass('esl_product_sync_jobs') IS NOT NULL AS "productQueue",
    to_regclass('esl_email_jobs') IS NOT NULL AS "emailQueue",
    to_regclass('esl_outbox') IS NOT NULL AS "bindingQueue",
    to_regclass('esl_label_resource_operations') IS NOT NULL AS "resourceAssignments",
    to_regclass('esl_import_jobs') IS NOT NULL AS "asyncImports",
    to_regclass('esl_worker_heartbeats') IS NOT NULL AS "operationalMonitoring",
    to_regclass('admin_entity_audit_logs') IS NOT NULL AS "entityLifecycle",
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('product_label_bindings') AND tgname = 'guard_binding_route' AND tgenabled <> 'D') AS "bindingRouteGuard",
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('esl_connections') AND tgname = 'guard_connection_identity' AND tgenabled <> 'D') AS "connectionIdentityGuard",
    EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('esl_resource_mappings')
      AND pg_get_constraintdef(oid) = 'UNIQUE (connection_id, resource_type, local_id, external_store_id)') AS "storeScopedMappings"
  `)).rows[0];
  if (!row || Object.values(row).some((value) => value !== true)) {
    throw Object.assign(new Error('Apply the pending V2 migrations before serving production traffic.'), { code: 'DATABASE_SCHEMA_OUTDATED' });
  }
  return row;
}

module.exports = { assertRuntimeSchema };