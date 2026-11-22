BEGIN;

CREATE TABLE IF NOT EXISTS pricing_request_receipts (
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  idempotency_key VARCHAR(120) NOT NULL,
  operation VARCHAR(80) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  request_token UUID NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','completed')),
  response_status SMALLINT,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (company_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS ix_pricing_request_receipts_cleanup
  ON pricing_request_receipts(status, updated_at);

COMMIT;
