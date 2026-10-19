-- Read-only mirror of the provider's label templates, synced per mapped store.
CREATE TABLE IF NOT EXISTS esl_templates (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  store_id UUID NOT NULL,
  external_id VARCHAR(180) NOT NULL,
  name VARCHAR(180),
  scene_number INTEGER,
  hardware_type VARCHAR(60),
  size VARCHAR(60),
  resolution VARCHAR(60),
  attr_category VARCHAR(120),
  attr_name VARCHAR(120),
  item_count INTEGER,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id) REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  UNIQUE (connection_id, store_id, external_id)
);

CREATE INDEX IF NOT EXISTS ix_esl_templates_company ON esl_templates(company_id, store_id);
