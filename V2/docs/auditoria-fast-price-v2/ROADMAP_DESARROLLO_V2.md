# ROADMAP_DESARROLLO_V2.md

## 1. Visión del roadmap

El roadmap debe priorizar la consolidación del dominio comercial del precio antes de ampliar proveedores o poner V2 en producción generalista. El repo demuestra que la base técnica de provider-neutral routing y product sync está bastante avanzada; la siguiente fase de valor debe centrarse en la experiencia operativa de precios y promociones.

---

## 2. Fase 1 — Correcciones estructurales

### Objetivos
- estabilizar arquitectura multi-tenant
- reforzar permisos y secretos
- cerrar brechas de integridad de datos
- definir el dominio de precios como entidad propia

### Componentes
- Backend: [V2/apps/backend-v2](../../apps/backend-v2)
- Infra: [V2/infrastructure/db](../../infrastructure/db)
- Seguridad: [V2/infrastructure/security](../../infrastructure/security)

### Cambios principales
- separar `products` de `product_prices`
- definir `company_id`/`store_id` y reglas de acceso por entidad
- reforzar auditoría de cambios de precio

### Esfuerzo
- 3 a 5 semanas

### Riesgos
- cambios de datos sin migración controlada
- inconsistencia de contexto entre tienda y conexión

---

## 3. Fase 2 — Gestión de precios

### Funcionalidades
- precio regular / promo / oferta
- precio por sucursal
- historial y vigencia
- programación de cambios
- cambios masivos
- importación Excel/CSV
- reglas de redondeo

### Componentes a reutilizar
- `products`
- `esl_store_mappings`
- `productSync`
- `provisioning.service.js`

### Componentes nuevos
- `price_history`
- `product_prices`
- `scheduled_price_changes`
- `price_rules`

### Esfuerzo
- 4 a 7 semanas

### Criterios de aceptación
- cambiar precio de un producto por sucursal sin tocar proveedor
- consultar historial y diferencias
- validar permisos por compañía y sucursal
- publicar cambios masivos con cola y auditoría

---

## 4. Fase 3 — ESL Multi-Vendor

### Funcionalidades
- admitir múltiples proveedores reales
- definir capacidades por modelo/firmware
- conexión por tienda y cuenta

### Evidencia actual
- ZKong real adapter: [V2/apps/backend-v2/src/adapters/zkong/zkong-adapter.js](../../apps/backend-v2/src/adapters/zkong/zkong-adapter.js)
- registry and broker: [V2/apps/backend-v2/src/adapters/production-registry.js](../../apps/backend-v2/src/adapters/production-registry.js)

### Componentes nuevos
- Hanshow / Solum / Pricer adapters
- capability matrix
- provider tests

### Esfuerzo
- 6 a 10 semanas por proveedor certificado

---

## 5. Fase 4 — Provisioning Engine

### Funcionalidades
- colas de publicación
- DLQ y retry controlado
- idempotencia por operación
- quiens de sincronización por determinada etiqueta

### Evidencia actual
- outbox and reconciliation: [V2/apps/backend-v2/src/production/outbox.worker.js](../../apps/backend-v2/src/production/outbox.worker.js), [V2/apps/backend-v2/src/production/reconciliation.service.js](../../apps/backend-v2/src/production/reconciliation.service.js)
- product sync worker: [V2/apps/backend-v2/src/production/product-sync.service.js](../../apps/backend-v2/src/production/product-sync.service.js)

### Esfuerzo
- 3 a 5 semanas

---

## 6. Fase 5 — Template Management

### Funcionalidades
- editor visual
- versioning
- compatibility by model
- rollback

### Evidencia actual
- `esl_templates` and sync endpoints: [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma), [V2/apps/backend-v2/src/production/provisioning.service.js](../../apps/backend-v2/src/production/provisioning.service.js)

### Esfuerzo
- 4 a 6 semanas

---

## 7. Fase 6 — Promociones y sincronización retail

### Funcionalidades
- precios promocionales y prioridad
- multibuy, combos, descuentos
- regla de compatibilidad
- importación y precedencia de fuentes

### Esfuerzo
- 5 a 8 semanas

---

## 8. Fase 7 — Operaciones móviles

### Funcionalidades
- escaneo de códigos
- asignación de etiquetas
- consulta de precios
- actualización local

### Esfuerzo
- 4 a 6 semanas

---

## 9. Fase 8 — Escalabilidad y producción

### Funcionalidades
- pruebas de carga
- observabilidad avanzada
- backup/restoration
- seguridad en producción
- alerting

### Esfuerzo
- 3 a 5 semanas

---

## 10. Prioridad recomendada

1. Dominios de precio y promociones
2. Historial y programación
3. Reglas de prioridad y precedencia
4. Multi-vendor certification beyond ZKong
5. Plantillas visuales avanzadas
6. Mobile operations
7. Scale and production hardening

La prioridad actual no es abrir más fabricantes, sino consolidar la base comercial del precio.
