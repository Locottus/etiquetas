BEGIN;

CREATE TABLE IF NOT EXISTS esl_email_jobs (
  id UUID PRIMARY KEY,
  requested_by UUID NOT NULL REFERENCES app_users(id),
  company_id UUID REFERENCES companies(id),
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  payload_ciphertext TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'accepted', 'failed', 'unknown')),
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provider_message_id VARCHAR(255),
  error_code VARCHAR(100),
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  UNIQUE (requested_by, idempotency_key)
);

CREATE INDEX IF NOT EXISTS ix_email_job_drain ON esl_email_jobs(status, next_attempt_at);

COMMIT;