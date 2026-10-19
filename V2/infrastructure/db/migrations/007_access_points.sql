-- Read-only mirror of the provider's access points (gateways), synced per mapped store.
CREATE TABLE IF NOT EXISTS esl_access_points (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  store_id UUID NOT NULL,
  external_id VARCHAR(180),
  mac VARCHAR(40) NOT NULL,
  name VARCHAR(180),
  model VARCHAR(120),
  serial_number VARCHAR(120),
  online BOOLEAN NOT NULL DEFAULT FALSE,
  operstate INTEGER,
  comment TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_seen_at TIMESTAMPTZ,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id, company_id) REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  UNIQUE (connection_id, store_id, mac)
);

CREATE INDEX IF NOT EXISTS ix_esl_access_points_company ON esl_access_points(company_id, store_id);
