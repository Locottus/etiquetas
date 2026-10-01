BEGIN;

ALTER TABLE products ALTER COLUMN currency DROP DEFAULT;

CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(180) NOT NULL,
  role VARCHAR(40) NOT NULL CHECK (role IN ('platform_admin', 'customer')),
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((role = 'platform_admin' AND company_id IS NULL) OR (role = 'customer' AND company_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_app_users_email_lower ON app_users(LOWER(email));
CREATE INDEX IF NOT EXISTS ix_app_users_company_role ON app_users(company_id, role);

COMMIT;