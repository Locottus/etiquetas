BEGIN;

ALTER TABLE scheduled_price_changes
  ADD COLUMN IF NOT EXISTS lease_token UUID,
  ADD COLUMN IF NOT EXISTS lease_until TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS ix_scheduled_price_changes_lease
  ON scheduled_price_changes(status, lease_until, scheduled_for);

CREATE INDEX IF NOT EXISTS ix_price_publication_events_correlation
  ON price_publication_events(correlation_id, product_id, connection_id, status);

COMMIT;
