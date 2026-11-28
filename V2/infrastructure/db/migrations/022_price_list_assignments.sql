BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_price_lists_id_company
  ON price_lists(id, company_id);

ALTER TABLE price_lists ALTER COLUMN status SET DEFAULT 'inactive';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'price_list_items'::regclass
      AND conname = 'price_list_items_list_company_fkey'
  ) THEN
    ALTER TABLE price_list_items
      ADD CONSTRAINT price_list_items_list_company_fkey
      FOREIGN KEY (price_list_id, company_id)
      REFERENCES price_lists(id, company_id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS price_list_assignments (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  price_list_id UUID NOT NULL,
  store_id UUID,
  channel VARCHAR(40),
  priority INTEGER NOT NULL DEFAULT 100,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (price_list_id, company_id)
    REFERENCES price_lists(id, company_id) ON DELETE CASCADE,
  FOREIGN KEY (store_id, company_id)
    REFERENCES stores(id, company_id),
  CHECK (store_id IS NOT NULL OR channel IS NOT NULL),
  CHECK (channel IS NULL OR channel ~ '^[a-z][a-z0-9_-]{0,39}$')
);

CREATE INDEX IF NOT EXISTS ix_price_list_assignments_lookup
  ON price_list_assignments(company_id, status, store_id, channel, priority, price_list_id);

ALTER TABLE admin_entity_audit_logs
  DROP CONSTRAINT IF EXISTS admin_entity_audit_logs_entity_type_check;

ALTER TABLE admin_entity_audit_logs
  ALTER COLUMN entity_type TYPE VARCHAR(24);

ALTER TABLE admin_entity_audit_logs
  ADD CONSTRAINT admin_entity_audit_logs_entity_type_check
  CHECK (entity_type IN (
    'company', 'store', 'user', 'product', 'promotion',
    'price_list', 'price_item', 'price_assignment'
  ));

COMMIT;
