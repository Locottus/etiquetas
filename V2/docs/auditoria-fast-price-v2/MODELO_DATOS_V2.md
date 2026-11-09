# MODELO_DATOS_V2.md

## 1. Estado actual de la base de datos V2

La base de datos de V2 está definida en [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma) y la guía de infraestructura en [V2/infrastructure/db/README.md](../../infrastructure/db/README.md).

El esquema actual ya contempla entidades clave para una plataforma ESL, entre ellas:

- `companies`
- `stores`
- `app_users`
- `products`
- `labels`
- `esl_connections`
- `esl_providers`
- `esl_store_mappings`
- `product_label_bindings`
- `esl_templates`
- `esl_access_points`
- `esl_operation_logs`
- `esl_connection_audit_logs`

Esto es una base sólida, pero no suficiente para cubrir el dominio profesional de precios y promociones.

---

## 2. Lo que existe hoy

### Productos

El modelo `Products` incluye:

- `price`
- `original_price`
- `promotion_text`
- `currency`
- `status`
- `store_id`

Ver [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma).

Esto permite un precio simple del producto, pero no:

- historial
- programación
- listas por empresa/sucursal
- promociones con prioridad
- diferencias entre precio regular y precio promocional
- control de vigencia en múltiples tiendas

### Conexiones y bindings

El esquema de `esl_connections`, `esl_store_mappings` y `product_label_bindings` resuelve bien el problema de routing y enlace de modo provider-neutral. Sin embargo, el flujo de negocio del precio sigue anclado al producto físico y no a una entidad de precio gestionada.

---

## 3. Modelo recomendado para la siguiente fase

### 3.1. Entidades recomendadas

- `product_prices`
  - id
  - company_id
  - store_id
  - product_id
  - price_type (`regular`, `promotion`, `offer`, `wholesale`, `member`)
  - unit_price
  - currency
  - valid_from
  - valid_to
  - status
  - source (`manual`, `api`, `erp`, `csv`, `promotion`)
  - created_by
  - created_at

- `price_history`
  - id
  - company_id
  - store_id
  - product_id
  - previous_price
  - new_price
  - currency
  - reason
  - actor_user_id
  - source
  - effective_at
  - created_at

- `price_lists`
  - id
  - company_id
  - store_id/null
  - name
  - status

- `price_list_items`
  - list_id
  - product_id
  - price_id

- `price_rules`
  - id
  - company_id
  - store_id
  - category_id
  - brand
  - supplier
  - effective_from
  - effective_to
  - rule_type
  - value
  - rounding_mode

- `promotions`
  - id
  - company_id
  - store_id
  - product_id or category scope
  - type
  - priority
  - effective_from
  - effective_to
  - status

- `promotion_assignments`
  - promotion_id
  - company_id
  - store_id
  - product_id

- `price_publication_events`
  - id
  - company_id
  - store_id
  - product_id
  - label_id
  - connection_id
  - source_price_id
  - status
  - result
  - correlation_id

---

## 4. Cambios recomendados frente al modelo actual

### Debe mantenerse

- `companies`
- `stores`
- `products`
- `labels`
- `esl_connections`
- `esl_store_mappings`
- `product_label_bindings`
- `esl_operation_logs`

### Debe evolucionar o separarse

- `products.price` debería ser una vista o snapshot, no la fuente única del negocio.
- El dominio de precios debería quedar separado del catálogo y de la publicación ESL.
- `promotion_text` no debe sustituir un sistema real de promociones.

---

## 5. Recomendaciones de integridad y tipos

- Usar `NUMERIC(18,4)` o `NUMERIC(19,4)` para valores monetarios, no `float`.
- Reforzar integridad por `company_id` y `store_id`.
- Registrar auditoría por cada cambio de valor.
- Mantener transacciones para cambios programados masivos.
- Añadir índices por `company_id + store_id + product_id + valid_from`.

---

## 6. Conclusión de datos

La base de datos V2 tiene una base sólida de operativa ESL, pero aún no modela el precio como entidad comercial. La diferencia entre “producto con precio”, “precio vigencia”, “precio publicado” y “precio confirmado” no está representada. En consecuencia, el modelo actual es suficiente para una capa de sincronización de producto, pero insuficiente para una plataforma de precios reta profesional.
