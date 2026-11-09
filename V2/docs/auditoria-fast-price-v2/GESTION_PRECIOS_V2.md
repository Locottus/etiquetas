# GESTION_PRECIOS_V2.md

## 1. Diagnóstico del módulo de precios

El dominio de precios en V2 aún no está separado de la entidad `products`. La evidencia más clara la muestra el modelo `Products` en [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma), donde el precio aparece como un atributo del producto:

- `price`
- `original_price`
- `currency`
- `promotion_text`

Además, la sincronización de producto y actualización de precio se implementa en [V2/apps/backend-v2/src/production/product-sync.service.js](../../apps/backend-v2/src/production/product-sync.service.js) y [V2/apps/backend-v2/src/production/provisioning.service.js](../../apps/backend-v2/src/production/provisioning.service.js).

Esto resuelve una capa operativa básica, pero no la capa de negocio del pricing.

---

## 2. Lo que sí existe

- un precio unitario en el producto
- update del precio en backend
- publicación del precio con sync jobs
- actualización de labels asociadas
- historial operativo de jobs y operations

Esto es útil para la publicación de etiqueta, pero no para la gestión comercial de precios.

---

## 3. Qué falta para una gestión de precios profesional

La auditoría exige distinguir:

1. precio maestro del producto
2. precio vigente por sucursal
3. precio promocional
4. precio publicado en etiqueta
5. precio confirmado físicamente

El modelo actual aún no diferencia estas capas.

Además, faltan elementos esenciales:

- historial de cambios
- precios por sucursal y por empresa
- vigencia programada
- validación de permisos + roles
- listas de precios
- reglas por categoría, marca, proveedor, segmento
- promociones con prioridad y conflictos
- cambios masivos con previsualización

---

## 4. Modelo recomendado

Debe implementarse un servicio de pricing con los siguientes objetivos:

- cada cambio de precio genera un registro histórico
- un precio tiene origen, vigencia y estado
- cada tienda puede resolver su propio precio vigente
- cada publicación a ESL debe ser tracable a un price_id y a una operación concreta
- promociones y reglas deben resolver final price antes de la publicación

---

## 5. Riesgos concretos del precio en V2

- inconsistencia entre precio del catálogo y precio publicado
- falta de trazabilidad de cambios
- riesgo de sobrescritura entre sucursales
- no hay validación de zona horaria ni vigencia
- no hay control de prioridad para promociones superpuestas
- no hay diferencia clara entre “aceptado por API” y “confirmado en etiqueta”

---

## 6. Conclusión

La madurez del módulo de precios en V2 está en un nivel inicial: es funcional para sincronizar una cifra de producto a un label, pero no está todavía al nivel de una solución de gestión de precios empresarial. El siguiente bloque de trabajo debe priorizar la separación del pricing del catálogo y la construcción del modelo de vigencia, historial y reglas.
