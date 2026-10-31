BEGIN;

CREATE TABLE IF NOT EXISTS esl_import_jobs (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID NOT NULL,
  requested_by UUID NOT NULL REFERENCES app_users(id),
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  filename VARCHAR(260) NOT NULL,
  file_ciphertext TEXT,
  commit_requested BOOLEAN NOT NULL,
  sync_requested BOOLEAN NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','cancelled')),
  total_rows INTEGER,
  processed_rows INTEGER NOT NULL DEFAULT 0,
  summary JSONB,
  error_code VARCHAR(100),
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (store_id,company_id) REFERENCES stores(id,company_id),
  UNIQUE (requested_by,idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_import_active_store ON esl_import_jobs(company_id,store_id) WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS ix_import_queue ON esl_import_jobs(status,created_at,id);
CREATE INDEX IF NOT EXISTS ix_import_company_store ON esl_import_jobs(company_id,store_id,created_at DESC);

CREATE TABLE IF NOT EXISTS esl_worker_heartbeats (
  instance_id UUID NOT NULL,
  worker VARCHAR(40) NOT NULL,
  enabled BOOLEAN NOT NULL,
  running BOOLEAN NOT NULL DEFAULT FALSE,
  interval_ms INTEGER NOT NULL,
  heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_started_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_error_code VARCHAR(100),
  PRIMARY KEY (instance_id,worker)
);

CREATE INDEX IF NOT EXISTS ix_products_company_catalog_order ON products(company_id,status,title,id);
CREATE INDEX IF NOT EXISTS ix_labels_company_catalog_order ON labels(company_id,display_code,id);
CREATE INDEX IF NOT EXISTS ix_products_company_sku_lower ON products(company_id,LOWER(sku));
CREATE INDEX IF NOT EXISTS ix_products_company_gtin_lower ON products(company_id,LOWER(gtin));
CREATE INDEX IF NOT EXISTS ix_labels_company_code_lower ON labels(company_id,LOWER(display_code));

COMMIT;