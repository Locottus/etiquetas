-- Durable outbox for provider operations (bind/unbind). Rows are created in the same transaction as the
-- binding reservation and operation log, and drained by the outbox worker with SKIP LOCKED leases.
-- Delivery is at-most-once: a lease that expires mid-call is handed to reconciliation, never replayed.
CREATE TABLE IF NOT EXISTS esl_outbox (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  operation_id UUID NOT NULL UNIQUE REFERENCES esl_operation_logs(id),
  kind VARCHAR(40) NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lease_until TIMESTAMPTZ,
  last_error_code VARCHAR(80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status IN ('queued', 'leased', 'done', 'dead')),
  FOREIGN KEY (connection_id, company_id) REFERENCES esl_connections(id, company_id)
);

CREATE INDEX IF NOT EXISTS ix_esl_outbox_drain ON esl_outbox(status, next_attempt_at);
