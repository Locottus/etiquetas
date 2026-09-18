-- ESL CRM V2 - fast-price initial schema (PostgreSQL)

CREATE TABLE IF NOT EXISTS companies (
  id UUID PRIMARY KEY,
  code VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(180) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stores (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  code VARCHAR(80),
  name VARCHAR(180) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID NULL REFERENCES stores(id),
  sku VARCHAR(120),
  gtin VARCHAR(40),
  title VARCHAR(260) NOT NULL,
  price NUMERIC(14,4),
  currency VARCHAR(10) DEFAULT 'USD',
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS labels (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID NULL REFERENCES stores(id),
  product_id UUID NULL REFERENCES products(id),
  display_code VARCHAR(140),
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esl_providers (
  id UUID PRIMARY KEY,
  code VARCHAR(60) UNIQUE NOT NULL,
  display_name VARCHAR(140) NOT NULL,
  adapter_key VARCHAR(100) UNIQUE NOT NULL,
  adapter_version VARCHAR(40) NOT NULL,
  config_schema JSONB NOT NULL,
  capabilities JSONB NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esl_connections (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  provider_id UUID NOT NULL REFERENCES esl_providers(id),
  name VARCHAR(180) NOT NULL,
  status VARCHAR(30) NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  secret_ref VARCHAR(255),
  secret_ciphertext TEXT,
  secret_version INTEGER NOT NULL DEFAULT 1,
  capability_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_test_at TIMESTAMPTZ,
  last_test_status VARCHAR(30),
  last_error_code VARCHAR(80),
  last_sync_at TIMESTAMPTZ,
  created_by UUID,
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_esl_connections_active_per_company
ON esl_connections(company_id)
WHERE status = 'active';

CREATE TABLE IF NOT EXISTS esl_store_mappings (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL REFERENCES esl_connections(id),
  store_id UUID NOT NULL REFERENCES stores(id),
  external_id VARCHAR(180) NOT NULL,
  external_parent_id VARCHAR(180),
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_sync_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(connection_id, store_id),
  UNIQUE(connection_id, external_id)
);

CREATE TABLE IF NOT EXISTS esl_resource_mappings (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL REFERENCES esl_connections(id),
  resource_type VARCHAR(40) NOT NULL,
  local_id UUID NOT NULL,
  external_id VARCHAR(180) NOT NULL,
  external_store_id VARCHAR(180),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(connection_id, resource_type, local_id),
  UNIQUE(connection_id, resource_type, external_id, external_store_id)
);

CREATE TABLE IF NOT EXISTS esl_operation_logs (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL REFERENCES esl_connections(id),
  company_id UUID NOT NULL REFERENCES companies(id),
  operation_type VARCHAR(60) NOT NULL,
  resource_type VARCHAR(40) NOT NULL,
  local_id UUID,
  idempotency_key VARCHAR(120),
  correlation_id VARCHAR(120) NOT NULL,
  status VARCHAR(30) NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER,
  provider_code VARCHAR(60),
  normalized_code VARCHAR(80),
  message TEXT,
  redacted_payload JSONB,
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  next_retry_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_esl_operation_logs_company_time
ON esl_operation_logs(company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_esl_operation_logs_connection_status
ON esl_operation_logs(connection_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS esl_connection_audit_logs (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL REFERENCES esl_connections(id),
  company_id UUID NOT NULL REFERENCES companies(id),
  event_type VARCHAR(60) NOT NULL,
  actor_user_id UUID,
  actor_role VARCHAR(60),
  before_snapshot JSONB,
  after_snapshot JSONB,
  ip_address VARCHAR(64),
  user_agent TEXT,
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_esl_connection_audit_logs_company_time
ON esl_connection_audit_logs(company_id, created_at DESC);
