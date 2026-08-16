-- 006_template_label_binding.sql
-- Relacion explicita etiqueta-template con historial auditable de bind/unbind.

CREATE TABLE IF NOT EXISTS etiqueta_template_binding (
  id UUID PRIMARY KEY,
  etiqueta_id UUID NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  empresa_id UUID REFERENCES empresa(id) ON DELETE SET NULL,
  tienda_id UUID REFERENCES tienda(id) ON DELETE SET NULL,
  zkong_store_id BIGINT,
  template_id BIGINT,
  template_name VARCHAR(255),
  scene_number INTEGER,
  operation VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'success',
  price_tag_code VARCHAR(120),
  item_bar_code VARCHAR(120),
  product_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
  provider_code INTEGER,
  provider_message TEXT,
  provider_payload JSONB,
  error_code VARCHAR(80),
  error_message TEXT,
  created_by VARCHAR(120),
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_etiqueta_template_binding_label
  ON etiqueta_template_binding(etiqueta_id, fecha_creacion DESC);

CREATE INDEX IF NOT EXISTS idx_etiqueta_template_binding_template
  ON etiqueta_template_binding(template_id, fecha_creacion DESC);
