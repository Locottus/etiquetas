BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM product_label_bindings AS binding
    JOIN labels AS label ON label.id = binding.label_id
    JOIN products AS product ON product.id = binding.product_id
    WHERE binding.status IN ('pending','active') AND (binding.company_id <> label.company_id
      OR binding.connection_id <> label.connection_id OR binding.company_id <> product.company_id
      OR (product.store_id IS NOT NULL AND product.store_id IS DISTINCT FROM label.store_id))) THEN
    RAISE EXCEPTION 'Existing active bindings have incompatible routes; reconcile before migrating';
  END IF;
END $$;

UPDATE esl_providers SET config_schema = jsonb_set(config_schema, '{x-identity-fields}', '["account","baseUrl"]')
WHERE adapter_key = 'zkong';

CREATE OR REPLACE FUNCTION esl_guard_binding_route() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE destination RECORD; product_store UUID;
BEGIN
  IF NEW.status NOT IN ('pending','active') THEN RETURN NEW; END IF;
  SELECT company_id,connection_id,store_id INTO destination FROM labels WHERE id = NEW.label_id FOR SHARE;
  IF NOT FOUND OR destination.company_id <> NEW.company_id OR destination.connection_id <> NEW.connection_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'LABEL_CONNECTION_MISMATCH';
  END IF;
  SELECT store_id INTO product_store FROM products WHERE id = NEW.product_id AND company_id = NEW.company_id FOR SHARE;
  IF product_store IS NOT NULL AND product_store IS DISTINCT FROM destination.store_id THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'PRODUCT_STORE_MISMATCH';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_binding_route ON product_label_bindings;
CREATE TRIGGER guard_binding_route BEFORE INSERT OR UPDATE OF status,label_id,connection_id,company_id,product_id
  ON product_label_bindings FOR EACH ROW EXECUTE FUNCTION esl_guard_binding_route();

CREATE OR REPLACE FUNCTION esl_guard_inventory_route() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  PERFORM 1 FROM esl_connections WHERE id = NEW.connection_id AND company_id = NEW.company_id FOR SHARE;
  IF TG_OP = 'UPDATE' THEN
    IF TG_TABLE_NAME = 'labels' AND (OLD.connection_id IS DISTINCT FROM NEW.connection_id OR OLD.store_id IS DISTINCT FROM NEW.store_id) THEN
      IF EXISTS (SELECT 1 FROM product_label_bindings WHERE label_id = OLD.id AND status IN ('pending','active')) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'LABEL_HAS_ACTIVE_BINDING';
      END IF;
    ELSIF TG_TABLE_NAME = 'esl_store_mappings' AND (OLD.connection_id IS DISTINCT FROM NEW.connection_id
      OR OLD.company_id IS DISTINCT FROM NEW.company_id OR OLD.store_id IS DISTINCT FROM NEW.store_id OR OLD.external_id IS DISTINCT FROM NEW.external_id) THEN
      IF EXISTS (SELECT 1 FROM labels WHERE connection_id = OLD.connection_id AND store_id = OLD.store_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'STORE_MAPPING_HAS_INVENTORY';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_label_route ON labels;
CREATE TRIGGER guard_label_route BEFORE INSERT OR UPDATE OF connection_id,company_id,store_id ON labels
  FOR EACH ROW EXECUTE FUNCTION esl_guard_inventory_route();
DROP TRIGGER IF EXISTS guard_store_mapping_route ON esl_store_mappings;
CREATE TRIGGER guard_store_mapping_route BEFORE INSERT OR UPDATE OF connection_id,company_id,store_id,external_id ON esl_store_mappings
  FOR EACH ROW EXECUTE FUNCTION esl_guard_inventory_route();

CREATE OR REPLACE FUNCTION esl_guard_connection_identity() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE schema_config JSONB; identity_fields JSONB; before_identity JSONB; after_identity JSONB;
BEGIN
  SELECT config_schema INTO schema_config FROM esl_providers WHERE id = OLD.provider_id;
  identity_fields := schema_config->'x-identity-fields';
  IF jsonb_typeof(identity_fields) = 'array' THEN
    SELECT jsonb_object_agg(field, COALESCE(OLD.config->field,schema_config->'properties'->field->'default','null'::jsonb)),
      jsonb_object_agg(field, COALESCE(NEW.config->field,schema_config->'properties'->field->'default','null'::jsonb))
      INTO before_identity,after_identity FROM jsonb_array_elements_text(identity_fields) AS fields(field);
  ELSE
    before_identity := OLD.config;
    after_identity := NEW.config;
  END IF;
  IF OLD.provider_id IS DISTINCT FROM NEW.provider_id OR OLD.company_id IS DISTINCT FROM NEW.company_id OR before_identity IS DISTINCT FROM after_identity THEN
    IF EXISTS (SELECT 1 FROM labels WHERE connection_id = OLD.id)
      OR EXISTS (SELECT 1 FROM esl_store_mappings WHERE connection_id = OLD.id)
      OR EXISTS (SELECT 1 FROM esl_resource_mappings WHERE connection_id = OLD.id) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'CONNECTION_IDENTITY_LOCKED';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_connection_identity ON esl_connections;
CREATE TRIGGER guard_connection_identity BEFORE UPDATE OF config,provider_id,company_id ON esl_connections
  FOR EACH ROW EXECUTE FUNCTION esl_guard_connection_identity();

COMMIT;