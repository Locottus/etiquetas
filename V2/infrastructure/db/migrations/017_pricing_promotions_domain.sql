BEGIN;

CREATE TABLE IF NOT EXISTS product_prices (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID,
  product_id UUID NOT NULL,
  price_type VARCHAR(30) NOT NULL CHECK (price_type IN ('regular','promotional','offer','wholesale','retail')),
  amount NUMERIC(14,4) NOT NULL CHECK (amount >= 0),
  currency VARCHAR(10) NOT NULL,
  unit_of_measure VARCHAR(40),
  min_quantity NUMERIC(14,4),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ,
  source VARCHAR(40) NOT NULL DEFAULT 'manual',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE INDEX IF NOT EXISTS ix_product_prices_company_scope
  ON product_prices(company_id, store_id, product_id, price_type, effective_from DESC);
CREATE INDEX IF NOT EXISTS ix_product_prices_active_window
  ON product_prices(company_id, is_active, effective_from DESC, effective_to);

CREATE TABLE IF NOT EXISTS price_history (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID,
  product_id UUID NOT NULL,
  price_id UUID NOT NULL REFERENCES product_prices(id),
  previous_amount NUMERIC(14,4),
  new_amount NUMERIC(14,4) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  change_type VARCHAR(40) NOT NULL,
  changed_by UUID,
  change_origin VARCHAR(60) NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status VARCHAR(40) NOT NULL,
  publication_status VARCHAR(60),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id)
);
CREATE INDEX IF NOT EXISTS ix_price_history_company_product_time
  ON price_history(company_id, product_id, effective_at DESC);

CREATE TABLE IF NOT EXISTS scheduled_price_changes (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID,
  product_id UUID,
  price_id UUID REFERENCES product_prices(id),
  payload JSONB NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','applied','failed','cancelled')),
  scheduled_for TIMESTAMPTZ NOT NULL,
  timezone VARCHAR(80) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ,
  last_error_code VARCHAR(80),
  last_error_detail TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id)
);
CREATE INDEX IF NOT EXISTS ix_scheduled_price_changes_queue
  ON scheduled_price_changes(status, scheduled_for, company_id);

CREATE TABLE IF NOT EXISTS price_lists (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  name VARCHAR(180) NOT NULL,
  description TEXT,
  currency VARCHAR(10) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, name)
);
CREATE INDEX IF NOT EXISTS ix_price_lists_company_status
  ON price_lists(company_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS price_list_items (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  price_list_id UUID NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
  product_id UUID NOT NULL,
  store_id UUID,
  price_type VARCHAR(30) NOT NULL CHECK (price_type IN ('regular','promotional','offer','wholesale','retail')),
  amount NUMERIC(14,4) NOT NULL CHECK (amount >= 0),
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE INDEX IF NOT EXISTS ix_price_list_items_scope
  ON price_list_items(company_id, price_list_id, product_id, store_id, is_active);

CREATE TABLE IF NOT EXISTS price_rules (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  name VARCHAR(180) NOT NULL,
  rule_type VARCHAR(40) NOT NULL,
  configuration JSONB NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_price_rules_company_priority
  ON price_rules(company_id, active, priority, updated_at DESC);

CREATE TABLE IF NOT EXISTS promotions (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  name VARCHAR(180) NOT NULL,
  promotion_type VARCHAR(40) NOT NULL,
  discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('percent','amount','fixed_price','multibuy')),
  discount_value NUMERIC(14,4),
  multibuy_buy_qty INTEGER,
  multibuy_pay_qty INTEGER,
  priority INTEGER NOT NULL DEFAULT 100,
  stackable BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  timezone VARCHAR(80) NOT NULL DEFAULT 'UTC',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (
    discount_type <> 'multibuy'
    OR (multibuy_buy_qty IS NOT NULL AND multibuy_pay_qty IS NOT NULL AND multibuy_buy_qty > multibuy_pay_qty AND multibuy_pay_qty > 0)
  )
);
CREATE INDEX IF NOT EXISTS ix_promotions_company_window
  ON promotions(company_id, status, starts_at, ends_at, priority);

CREATE TABLE IF NOT EXISTS promotion_assignments (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  promotion_id UUID NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
  store_id UUID,
  product_id UUID,
  category VARCHAR(120),
  brand VARCHAR(120),
  priority_override INTEGER,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id)
);
CREATE INDEX IF NOT EXISTS ix_promotion_assignments_scope
  ON promotion_assignments(company_id, promotion_id, store_id, product_id, status);

CREATE TABLE IF NOT EXISTS promotion_conflicts (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  left_promotion_id UUID NOT NULL REFERENCES promotions(id),
  right_promotion_id UUID NOT NULL REFERENCES promotions(id),
  product_id UUID,
  store_id UUID,
  resolution VARCHAR(40) NOT NULL,
  resolved_promotion_id UUID REFERENCES promotions(id),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id)
);
CREATE INDEX IF NOT EXISTS ix_promotion_conflicts_company_time
  ON promotion_conflicts(company_id, detected_at DESC);

CREATE TABLE IF NOT EXISTS price_publication_events (
  id UUID PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id),
  store_id UUID,
  product_id UUID NOT NULL,
  price_id UUID NOT NULL REFERENCES product_prices(id),
  label_id UUID,
  connection_id UUID,
  scheduled_change_id UUID REFERENCES scheduled_price_changes(id),
  status VARCHAR(50) NOT NULL CHECK (
    status IN (
      'price_pending','price_scheduled','price_active','publication_pending',
      'publication_processing','published','publication_failed','publication_requires_verification'
    )
  ),
  provider_status VARCHAR(40),
  attempt INTEGER NOT NULL DEFAULT 1,
  published_amount NUMERIC(14,4),
  currency VARCHAR(10),
  error_code VARCHAR(80),
  error_detail TEXT,
  correlation_id VARCHAR(120) NOT NULL,
  requested_by UUID,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (product_id, company_id) REFERENCES products(id, company_id),
  FOREIGN KEY (store_id, company_id) REFERENCES stores(id, company_id),
  FOREIGN KEY (connection_id, company_id) REFERENCES esl_connections(id, company_id),
  FOREIGN KEY (label_id, company_id) REFERENCES labels(id, company_id)
);
CREATE INDEX IF NOT EXISTS ix_price_publication_events_company_status_time
  ON price_publication_events(company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_price_publication_events_product_store
  ON price_publication_events(company_id, product_id, store_id, created_at DESC);

COMMIT;
