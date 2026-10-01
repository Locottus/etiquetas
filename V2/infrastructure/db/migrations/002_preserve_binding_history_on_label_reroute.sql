BEGIN;

ALTER TABLE labels
  ADD CONSTRAINT uq_labels_id_company UNIQUE (id, company_id);

ALTER TABLE product_label_bindings
  DROP CONSTRAINT IF EXISTS product_label_bindings_label_id_connection_id_fkey;

ALTER TABLE product_label_bindings
  ADD CONSTRAINT fk_product_label_bindings_label_company
  FOREIGN KEY (label_id, company_id)
  REFERENCES labels(id, company_id);

COMMIT;