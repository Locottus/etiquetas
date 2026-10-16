INSERT INTO esl_providers (
  id,
  code,
  display_name,
  adapter_key,
  adapter_version,
  config_schema,
  secret_schema,
  capabilities,
  active
)
VALUES (
  '00000000-0000-4000-8000-000000000002',
  'zkong2',
  'ZKONG2 Simulator',
  'zkong2-simulator',
  '1.1.0-simulator',
  '{
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "simulationProfile": { "type": "string", "enum": ["standard", "SIMULATED"], "default": "standard" }
    }
  }'::jsonb,
  '{
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "additionalProperties": false
  }'::jsonb,
  '{
    "authentication": true,
    "preflight": true,
    "stores": true,
    "products": true,
    "labels": true,
    "bindings": true,
    "unbinding": true,
    "refresh": true,
    "templates": false,
    "accessPoints": false,
    "media": false,
    "reconciliation": false
  }'::jsonb,
  TRUE
)
ON CONFLICT (code) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  adapter_key = EXCLUDED.adapter_key,
  adapter_version = EXCLUDED.adapter_version,
  config_schema = EXCLUDED.config_schema,
  secret_schema = EXCLUDED.secret_schema,
  capabilities = EXCLUDED.capabilities;