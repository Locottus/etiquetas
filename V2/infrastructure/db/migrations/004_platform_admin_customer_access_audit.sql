BEGIN;

CREATE TABLE IF NOT EXISTS platform_admin_customer_access_logs (
  id UUID PRIMARY KEY,
  actor_user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  event_type VARCHAR(60) NOT NULL,
  http_method VARCHAR(10) NOT NULL,
  request_path TEXT NOT NULL,
  resource_type VARCHAR(60),
  resource_id VARCHAR(180),
  request_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  response_status SMALLINT,
  correlation_id VARCHAR(120) NOT NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_platform_admin_customer_access_company_time
ON platform_admin_customer_access_logs(company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_platform_admin_customer_access_actor_time
ON platform_admin_customer_access_logs(actor_user_id, created_at DESC);

COMMIT;
