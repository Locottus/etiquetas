BEGIN;

ALTER TABLE admin_entity_audit_logs
  DROP CONSTRAINT IF EXISTS admin_entity_audit_logs_entity_type_check;

ALTER TABLE admin_entity_audit_logs
  ADD CONSTRAINT admin_entity_audit_logs_entity_type_check
  CHECK (entity_type IN ('company', 'store', 'user', 'product', 'promotion'));

COMMIT;
