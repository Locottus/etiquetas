-- Provider-facing product attributes that V1 stored on articulo and sends to ZKONG with every publish.
ALTER TABLE products ADD COLUMN IF NOT EXISTS original_price NUMERIC(14,4);
ALTER TABLE products ADD COLUMN IF NOT EXISTS promotion_text TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS unit_name INTEGER;
ALTER TABLE products ADD COLUMN IF NOT EXISTS attr_category VARCHAR(120);
ALTER TABLE products ADD COLUMN IF NOT EXISTS attr_name VARCHAR(120);
-- Keys custFeature1..custFeature12; kept as JSON because they are free-form display fields.
ALTER TABLE products ADD COLUMN IF NOT EXISTS cust_features JSONB NOT NULL DEFAULT '{}'::jsonb;
