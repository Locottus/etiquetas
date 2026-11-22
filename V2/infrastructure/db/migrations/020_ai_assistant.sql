BEGIN;

CREATE TABLE IF NOT EXISTS ai_provider_configs (
  provider TEXT PRIMARY KEY CHECK (provider = 'deepseek'),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  model TEXT NOT NULL,
  max_output_tokens INTEGER NOT NULL CHECK (max_output_tokens BETWEEN 128 AND 8192),
  timeout_ms INTEGER NOT NULL CHECK (timeout_ms BETWEEN 1000 AND 120000),
  secret_ciphertext TEXT,
  secret_version INTEGER NOT NULL DEFAULT 0,
  updated_by UUID NOT NULL REFERENCES app_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_company_entitlements (
  company_id UUID PRIMARY KEY REFERENCES companies(id),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  monthly_limit_micros BIGINT NOT NULL CHECK (monthly_limit_micros BETWEEN 0 AND 9007199254740991),
  support_contact VARCHAR(300) NOT NULL,
  updated_by UUID NOT NULL REFERENCES app_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_platform_entitlement (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  monthly_limit_micros BIGINT NOT NULL CHECK (monthly_limit_micros BETWEEN 0 AND 9007199254740991),
  updated_by UUID NOT NULL REFERENCES app_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_model_prices (
  id UUID PRIMARY KEY,
  model TEXT NOT NULL,
  provider_input_micros BIGINT NOT NULL CHECK (provider_input_micros > 0),
  provider_cached_input_micros BIGINT NOT NULL CHECK (provider_cached_input_micros > 0),
  provider_output_micros BIGINT NOT NULL CHECK (provider_output_micros > 0),
  commercial_input_micros BIGINT NOT NULL CHECK (commercial_input_micros > 0),
  commercial_cached_input_micros BIGINT NOT NULL CHECK (commercial_cached_input_micros > 0),
  commercial_output_micros BIGINT NOT NULL CHECK (commercial_output_micros > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ai_model_prices_active ON ai_model_prices(model) WHERE active;

CREATE TABLE IF NOT EXISTS ai_budget_periods (
  company_id UUID REFERENCES companies(id),
  scope_id UUID GENERATED ALWAYS AS (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  period_start DATE NOT NULL CHECK (EXTRACT(DAY FROM period_start) = 1),
  spent_micros BIGINT NOT NULL DEFAULT 0 CHECK (spent_micros >= 0),
  reserved_micros BIGINT NOT NULL DEFAULT 0 CHECK (reserved_micros >= 0),
  topup_micros BIGINT NOT NULL DEFAULT 0 CHECK (topup_micros >= 0),
  CHECK (company_id IS NOT NULL OR topup_micros = 0),
  PRIMARY KEY (scope_id, period_start)
);

CREATE TABLE IF NOT EXISTS ai_company_topups (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  period_start DATE NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL,
  amount_micros BIGINT NOT NULL CHECK (amount_micros > 0),
  created_by UUID NOT NULL REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS ai_conversations (
  id UUID PRIMARY KEY,
  company_id UUID REFERENCES companies(id),
  scope_id UUID GENERATED ALWAYS AS (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  user_id UUID NOT NULL REFERENCES app_users(id),
  title VARCHAR(120) NOT NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (company_id IS NULL OR company_id <> '00000000-0000-0000-0000-000000000000'::uuid),
  UNIQUE (id, scope_id, user_id)
);
CREATE INDEX IF NOT EXISTS ix_ai_conversations_owner
  ON ai_conversations(company_id, user_id, updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS ai_requests (
  id UUID PRIMARY KEY,
  company_id UUID REFERENCES companies(id),
  scope_id UUID GENERATED ALWAYS AS (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  user_id UUID NOT NULL REFERENCES app_users(id),
  conversation_id UUID NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'completed', 'failed', 'unknown')),
  period_start DATE NOT NULL,
  reserved_provider_micros BIGINT NOT NULL CHECK (reserved_provider_micros >= 0),
  reserved_commercial_micros BIGINT NOT NULL CHECK (reserved_commercial_micros >= 0),
  price_id UUID NOT NULL REFERENCES ai_model_prices(id),
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  cached_prompt_tokens INTEGER,
  provider_request_id VARCHAR(255),
  error_code VARCHAR(80),
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scope_id, user_id, idempotency_key),
  UNIQUE (id, scope_id),
  UNIQUE (id, scope_id, user_id, conversation_id),
  FOREIGN KEY (conversation_id, scope_id, user_id)
    REFERENCES ai_conversations(id, scope_id, user_id)
);
CREATE INDEX IF NOT EXISTS ix_ai_requests_company_time ON ai_requests(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_ai_requests_company_period ON ai_requests(company_id, period_start);
CREATE INDEX IF NOT EXISTS ix_ai_requests_pending ON ai_requests(status, updated_at) WHERE status IN ('reserved', 'unknown');

CREATE TABLE IF NOT EXISTS ai_messages (
  id UUID PRIMARY KEY,
  company_id UUID REFERENCES companies(id),
  scope_id UUID GENERATED ALWAYS AS (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  user_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  request_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content_ciphertext TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (request_id, role),
  FOREIGN KEY (conversation_id, scope_id, user_id)
    REFERENCES ai_conversations(id, scope_id, user_id),
  FOREIGN KEY (request_id, scope_id, user_id, conversation_id)
    REFERENCES ai_requests(id, scope_id, user_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS ix_ai_messages_conversation ON ai_messages(conversation_id, created_at, id);

CREATE TABLE IF NOT EXISTS ai_usage_ledger (
  id UUID PRIMARY KEY,
  company_id UUID REFERENCES companies(id),
  scope_id UUID GENERATED ALWAYS AS (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  user_id UUID REFERENCES app_users(id),
  request_id UUID,
  event_type TEXT NOT NULL CHECK (event_type IN ('reservation', 'settlement', 'release', 'adjustment', 'reconciliation')),
  provider_micros BIGINT NOT NULL DEFAULT 0,
  commercial_micros BIGINT NOT NULL DEFAULT 0,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (request_id, scope_id) REFERENCES ai_requests(id, scope_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ai_usage_request_event
  ON ai_usage_ledger(request_id, event_type) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_ai_usage_company_time ON ai_usage_ledger(company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_admin_audit_log (
  id UUID PRIMARY KEY,
  actor_user_id UUID NOT NULL REFERENCES app_users(id),
  company_id UUID REFERENCES companies(id),
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_ai_admin_audit_company_time ON ai_admin_audit_log(company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_access_audit_log (
  id UUID PRIMARY KEY,
  actor_user_id UUID NOT NULL REFERENCES app_users(id),
  company_id UUID REFERENCES companies(id),
  conversation_id UUID REFERENCES ai_conversations(id),
  request_id UUID REFERENCES ai_requests(id),
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_ai_access_audit_company_time ON ai_access_audit_log(company_id, created_at DESC);

COMMIT;
