BEGIN;

UPDATE esl_resource_mappings SET external_store_id = '' WHERE external_store_id IS NULL;
ALTER TABLE esl_resource_mappings ALTER COLUMN external_store_id SET DEFAULT '';
ALTER TABLE esl_resource_mappings ALTER COLUMN external_store_id SET NOT NULL;

DO $$
DECLARE existing RECORD;
BEGIN
  FOR existing IN SELECT conname FROM pg_constraint
    WHERE conrelid = 'esl_resource_mappings'::regclass
      AND pg_get_constraintdef(oid) = 'UNIQUE (connection_id, resource_type, local_id)'
  LOOP
    EXECUTE format('ALTER TABLE esl_resource_mappings DROP CONSTRAINT %I', existing.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'esl_resource_mappings'::regclass
    AND pg_get_constraintdef(oid) = 'UNIQUE (connection_id, resource_type, local_id, external_store_id)') THEN
    ALTER TABLE esl_resource_mappings ADD CONSTRAINT uq_resource_local_store
      UNIQUE (connection_id, resource_type, local_id, external_store_id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS esl_product_sync_jobs (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  product_id UUID NOT NULL,
  connection_id UUID NOT NULL,
  store_id UUID NOT NULL,
  external_store_id VARCHAR(180) NOT NULL,
  revision BIGINT NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'leased', 'synced', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  error_code VARCHAR(100),
  correlation_id VARCHAR(120) NOT NULL,
  synced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id),
  FOREIGN KEY (connection_id, company_id) REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  UNIQUE (company_id, product_id, connection_id, external_store_id)
);

CREATE INDEX IF NOT EXISTS ix_product_sync_drain ON esl_product_sync_jobs(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS ix_product_sync_company ON esl_product_sync_jobs(company_id, store_id, status);

COMMIT;