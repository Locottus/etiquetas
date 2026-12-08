BEGIN;

ALTER TABLE esl_email_jobs
  ADD COLUMN IF NOT EXISTS notification_type VARCHAR(80),
  ADD COLUMN IF NOT EXISTS notification_event_id VARCHAR(120),
  ADD COLUMN IF NOT EXISTS recipient_user_id UUID REFERENCES app_users(id),
  ADD COLUMN IF NOT EXISTS provider VARCHAR(30);

CREATE INDEX IF NOT EXISTS ix_email_notification_audit
  ON esl_email_jobs (company_id, recipient_user_id, created_at DESC)
  WHERE notification_type IS NOT NULL;

CREATE TABLE IF NOT EXISTS app_user_notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  informational_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
