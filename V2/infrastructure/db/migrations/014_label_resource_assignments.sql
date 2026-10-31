BEGIN;

CREATE TABLE IF NOT EXISTS esl_label_resource_operations (
  id UUID PRIMARY KEY REFERENCES esl_operation_logs(id),
  company_id UUID NOT NULL REFERENCES companies(id),
  connection_id UUID NOT NULL,
  store_id UUID NOT NULL,
  label_id UUID NOT NULL,
  binding_id UUID NOT NULL REFERENCES product_label_bindings(id),
  product_id UUID NOT NULL,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('template','accessPoint')),
  resource_id UUID NOT NULL,
  external_store_id VARCHAR(180) NOT NULL,
  external_label_id VARCHAR(180) NOT NULL,
  external_resource_id VARCHAR(180) NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','accepted','failed','unknown')),
  command_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token UUID,
  lease_until TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  error_code VARCHAR(100),
  requested_by UUID REFERENCES app_users(id),
  correlation_id VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (connection_id,company_id) REFERENCES esl_connections(id,company_id),
  FOREIGN KEY (label_id,company_id) REFERENCES labels(id,company_id),
  FOREIGN KEY (store_id,company_id) REFERENCES stores(id,company_id),
  FOREIGN KEY (product_id,company_id) REFERENCES products(id,company_id),
  UNIQUE (company_id,label_id,kind,idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_label_resource_reservation ON esl_label_resource_operations(label_id)
  WHERE status IN ('queued','sending','unknown');
CREATE INDEX IF NOT EXISTS ix_label_resource_drain ON esl_label_resource_operations(status,next_attempt_at);
CREATE INDEX IF NOT EXISTS ix_label_resource_product ON esl_label_resource_operations(company_id,product_id,connection_id,status);
CREATE INDEX IF NOT EXISTS ix_products_company_gtin_store ON products(company_id,gtin,store_id);
CREATE INDEX IF NOT EXISTS ix_products_company_sku_store ON products(company_id,sku,store_id);
CREATE INDEX IF NOT EXISTS ix_labels_company_connection_store ON labels(company_id,connection_id,store_id,display_code);
CREATE INDEX IF NOT EXISTS ix_product_sync_queued_order ON esl_product_sync_jobs(next_attempt_at,id) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS ix_product_sync_expired_lease ON esl_product_sync_jobs(lease_until) WHERE status = 'leased';

CREATE OR REPLACE FUNCTION esl_guard_assignment_target() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM labels AS label JOIN product_label_bindings AS binding ON binding.label_id = label.id
    AND binding.company_id = label.company_id AND binding.connection_id = label.connection_id AND binding.status = 'active'
    JOIN esl_operation_logs AS operation ON operation.id = NEW.id AND operation.company_id = label.company_id AND operation.connection_id = label.connection_id
    WHERE label.id = NEW.label_id AND label.company_id = NEW.company_id AND label.connection_id = NEW.connection_id
      AND label.store_id = NEW.store_id AND binding.id = NEW.binding_id AND binding.product_id = NEW.product_id) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'RESOURCE_ASSIGNMENT_ROUTE_MISMATCH';
  END IF;
  IF NEW.kind = 'template' THEN
    IF NOT EXISTS (SELECT 1 FROM esl_templates WHERE id = NEW.resource_id AND company_id = NEW.company_id
      AND connection_id = NEW.connection_id AND store_id = NEW.store_id AND external_id = NEW.external_resource_id) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'RESOURCE_SCOPE_MISMATCH';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM esl_access_points WHERE id = NEW.resource_id AND company_id = NEW.company_id
      AND connection_id = NEW.connection_id AND store_id = NEW.store_id AND mac = NEW.external_resource_id) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'RESOURCE_SCOPE_MISMATCH';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_assignment_target ON esl_label_resource_operations;
CREATE TRIGGER guard_assignment_target BEFORE INSERT ON esl_label_resource_operations FOR EACH ROW EXECUTE FUNCTION esl_guard_assignment_target();

CREATE OR REPLACE FUNCTION esl_guard_resource_reservation() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM esl_label_resource_operations WHERE binding_id = OLD.id AND status IN ('queued','sending','unknown'))
    AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.product_id IS DISTINCT FROM OLD.product_id
      OR NEW.connection_id IS DISTINCT FROM OLD.connection_id OR NEW.label_id IS DISTINCT FROM OLD.label_id
      OR NEW.metadata->>'pendingUnbindId' IS DISTINCT FROM OLD.metadata->>'pendingUnbindId') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'LABEL_RESOURCE_OPERATION_PENDING';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_resource_reservation ON product_label_bindings;
CREATE TRIGGER guard_resource_reservation BEFORE UPDATE ON product_label_bindings
  FOR EACH ROW EXECUTE FUNCTION esl_guard_resource_reservation();

UPDATE esl_providers SET capabilities = capabilities || '{"templateAssignment":true,"accessPointAssignment":true}'::jsonb
  WHERE adapter_key = 'zkong';

COMMIT;