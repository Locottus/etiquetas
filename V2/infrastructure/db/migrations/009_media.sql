-- References to media uploaded to a provider. Only the provider's path and file metadata are stored, never the bytes.
CREATE TABLE IF NOT EXISTS esl_media (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  store_id UUID NOT NULL,
  kind VARCHAR(40) NOT NULL,
  product_code VARCHAR(180),
  media_path TEXT,
  content_type VARCHAR(60) NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 CHAR(64) NOT NULL,
  uploaded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id) REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id)
);

CREATE INDEX IF NOT EXISTS ix_esl_media_company ON esl_media(company_id, store_id, created_at DESC);
