'use strict';

async function assertRuntimeSchema(database) {
  const row = (await database.query(`SELECT
    to_regclass('esl_product_sync_jobs') IS NOT NULL AS "productQueue",
    to_regclass('esl_email_jobs') IS NOT NULL AS "emailQueue",
    to_regclass('app_user_notification_preferences') IS NOT NULL AS "notificationPreferences",
    to_regclass('esl_password_reset_tokens') IS NOT NULL AS "passwordRecovery",
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
      AND table_name = 'esl_email_jobs' AND column_name = 'notification_type') AS "notificationAudit",
    to_regclass('esl_outbox') IS NOT NULL AS "bindingQueue",
    to_regclass('esl_label_resource_operations') IS NOT NULL AS "resourceAssignments",
    to_regclass('esl_import_jobs') IS NOT NULL AS "asyncImports",
    to_regclass('product_prices') IS NOT NULL AS "productPrices",
    to_regclass('price_history') IS NOT NULL AS "priceHistory",
    to_regclass('scheduled_price_changes') IS NOT NULL AS "scheduledPriceChanges",
    to_regclass('price_lists') IS NOT NULL AS "priceLists",
    to_regclass('price_list_items') IS NOT NULL AS "priceListItems",
    to_regclass('price_list_assignments') IS NOT NULL AS "priceListAssignments",
    to_regclass('price_rules') IS NOT NULL AS "priceRules",
    to_regclass('promotions') IS NOT NULL AS "promotions",
    to_regclass('promotion_assignments') IS NOT NULL AS "promotionAssignments",
    to_regclass('promotion_conflicts') IS NOT NULL AS "promotionConflicts",
    to_regclass('price_publication_events') IS NOT NULL AS "pricePublicationEvents",
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema()
      AND table_name = 'scheduled_price_changes' AND column_name = 'lease_token') AS "priceScheduleLease",
    to_regclass('ix_price_publication_events_correlation') IS NOT NULL AS "pricePublicationCorrelationIndex",
    to_regclass('pricing_request_receipts') IS NOT NULL AS "pricingIdempotencyReceipts",
    EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('admin_entity_audit_logs')
      AND conname = 'admin_entity_audit_logs_entity_type_check'
      AND pg_get_constraintdef(oid) LIKE '%promotion%'
      AND pg_get_constraintdef(oid) LIKE '%price_list%'
      AND pg_get_constraintdef(oid) LIKE '%price_item%'
      AND pg_get_constraintdef(oid) LIKE '%price_assignment%') AS "pricingLifecycleAudit",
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