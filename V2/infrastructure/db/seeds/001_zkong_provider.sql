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
  '00000000-0000-4000-8000-000000000001',
  'zkong',
  'ZKONG',
  'zkong',
  '1.1.0',
  '{
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "additionalProperties": false,
    "x-identity-fields": ["account", "baseUrl"],
    "properties": {
      "account": { "type": "string", "minLength": 1 },
      "baseUrl": { "type": "string", "enum": ["https://esl-eu.zkong.com"], "default": "https://esl-eu.zkong.com" },
      "language": { "type": "string", "default": "en" },
      "requestTimeoutMs": { "type": "integer", "minimum": 1000, "default": 25000 },
      "authCacheTtlMs": { "type": "integer", "minimum": 0, "default": 600000 }
    },
    "required": ["account"]
  }'::jsonb,
  '{
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "password": { "type": "string", "minLength": 1, "writeOnly": true }
    },
    "required": ["password"]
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
    "templates": true,
    "templateAssignment": true,
    "accessPointAssignment": true,
    "accessPoints": true,
    "media": true,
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
  capabilities = EXCLUDED.capabilities,
  active = EXCLUDED.active,
  updated_at = NOW();