BEGIN;

-- Reversible deactivation of companies, stores, users and products by platform admins.
CREATE TABLE IF NOT EXISTS admin_entity_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(20) NOT NULL CHECK (entity_type IN ('company','store','user','product')),
  entity_id UUID NOT NULL,
  company_id UUID REFERENCES companies(id),
  event_type VARCHAR(40) NOT NULL,
  reason VARCHAR(500),
  actor_user_id UUID NOT NULL REFERENCES app_users(id),
  actor_role VARCHAR(40) NOT NULL,
  before_snapshot JSONB,
  after_snapshot JSONB,
  ip_address VARCHAR(80),
  user_agent VARCHAR(300),
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_admin_entity_audit_entity ON admin_entity_audit_logs(entity_type,entity_id,created_at DESC);
CREATE INDEX IF NOT EXISTS ix_admin_entity_audit_company ON admin_entity_audit_logs(company_id,created_at DESC);
CREATE INDEX IF NOT EXISTS ix_products_company_status_store ON products(company_id,status,store_id);

COMMIT;
