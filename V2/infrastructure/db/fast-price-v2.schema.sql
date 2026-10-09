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
  UNIQUE(company_id, code),
  UNIQUE(id, company_id)
);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID NULL,
  sku VARCHAR(120),
  gtin VARCHAR(40),
  title VARCHAR(260) NOT NULL,
  price NUMERIC(14,4),
  currency VARCHAR(10),
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id, company_id),
  FOREIGN KEY (store_id, company_id)
    REFERENCES stores(id, company_id)
);

CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  display_name VARCHAR(180) NOT NULL,
  role VARCHAR(40) NOT NULL CHECK (role IN ('platform_admin', 'customer')),
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((role = 'platform_admin' AND company_id IS NULL) OR (role = 'customer' AND company_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_app_users_email_lower ON app_users(LOWER(email));
CREATE INDEX IF NOT EXISTS ix_app_users_company_role ON app_users(company_id, role);

CREATE TABLE IF NOT EXISTS esl_providers (
  id UUID PRIMARY KEY,
  code VARCHAR(60) UNIQUE NOT NULL,
  display_name VARCHAR(140) NOT NULL,
  adapter_key VARCHAR(100) UNIQUE NOT NULL,
  adapter_version VARCHAR(40) NOT NULL,
  config_schema JSONB NOT NULL,
  secret_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(id, company_id),
  UNIQUE(company_id, provider_id, name)
);

CREATE INDEX IF NOT EXISTS ix_esl_connections_company_status
ON esl_connections(company_id, status);

CREATE TABLE IF NOT EXISTS labels (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  store_id UUID NULL,
  display_code VARCHAR(140) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id)
    REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (store_id, company_id)
    REFERENCES stores(id, company_id),
  UNIQUE(id, connection_id),
  UNIQUE(id, company_id),
  UNIQUE(connection_id, display_code)
);

CREATE INDEX IF NOT EXISTS ix_labels_company_connection_status
ON labels(company_id, connection_id, status);

CREATE TABLE IF NOT EXISTS esl_store_mappings (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  store_id UUID NOT NULL,
  external_id VARCHAR(180) NOT NULL,
  external_parent_id VARCHAR(180),
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_sync_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id)
    REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (store_id, company_id)
    REFERENCES stores(id, company_id),
  UNIQUE(connection_id, store_id),
  UNIQUE(connection_id, external_id)
);

CREATE TABLE IF NOT EXISTS esl_resource_mappings (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  resource_type VARCHAR(40) NOT NULL,
  local_id UUID NOT NULL,
  external_id VARCHAR(180) NOT NULL,
  external_store_id VARCHAR(180),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id)
    REFERENCES esl_connections(id, company_id),
  UNIQUE(connection_id, resource_type, local_id),
  UNIQUE(connection_id, resource_type, external_id, external_store_id)
);

CREATE TABLE IF NOT EXISTS product_label_bindings (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  label_id UUID NOT NULL,
  product_id UUID NOT NULL,
  template_local_id UUID,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  bound_by UUID,
  bound_at TIMESTAMPTZ,
  unbound_at TIMESTAMPTZ,
  last_operation_id UUID,
  last_error_code VARCHAR(80),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id)
    REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (label_id, company_id)
    REFERENCES labels(id, company_id),
  FOREIGN KEY (product_id, company_id)
    REFERENCES products(id, company_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_product_label_bindings_active_label
ON product_label_bindings(label_id)
WHERE status IN ('pending', 'active');

CREATE INDEX IF NOT EXISTS ix_product_label_bindings_product
ON product_label_bindings(company_id, product_id, status);

CREATE TABLE IF NOT EXISTS esl_operation_logs (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id)
    REFERENCES esl_connections(id, company_id)
);

CREATE INDEX IF NOT EXISTS ix_esl_operation_logs_company_time
ON esl_operation_logs(company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_esl_operation_logs_connection_status
ON esl_operation_logs(connection_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS esl_connection_audit_logs (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL,
  company_id UUID NOT NULL REFERENCES companies(id),
  event_type VARCHAR(60) NOT NULL,
  actor_user_id UUID,
  actor_role VARCHAR(60),
  before_snapshot JSONB,
  after_snapshot JSONB,
  ip_address VARCHAR(64),
  user_agent TEXT,
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id)
    REFERENCES esl_connections(id, company_id)
);

CREATE INDEX IF NOT EXISTS ix_esl_connection_audit_logs_company_time
ON esl_connection_audit_logs(company_id, created_at DESC);
