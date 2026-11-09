# MATRIZ_FUNCIONAL_V2.md

## 1. Matriz comparativa Fast-Price V2 vs. referencia funcional

Se utiliza ShelfTalker como referencia funcional y comercial, pero sin suponer detalles internos no publicados. La matriz refleja un diagnóstico basado en evidencia del repositorio V2.

| Funcionalidad | Estado actual | Evidencia en código | Brecha detectada | Prioridad | Esfuerzo |
|---|---|---|---|---|---|
| Multiempresa | IMPLEMENTADO | [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma), [V2/README.md](../../README.md) | Hay aislamiento, pero falta control comercial más avanzado por empresa y rol | Alta | Medio |
| Multisucursal | IMPLEMENTADO PARCIAL | `stores`, `esl_store_mappings`, `company_id` en schema | Falta gestión comercial de precios por sucursal con reglas y permisos avanzados | Alta | Medio |
| Catálogo de productos | PARCIAL | `products`, import products, product sync service | Hay CRUD básico y sincronización, pero no catálogo central avanzado ni atributos financieros completos | Alta | Medio |
| Gestión de precios | PARCIAL | `Products.price`, `updateProductPrice`, `enqueue`, `productSync` | El precio está acoplado al producto, no a un modelo de precios maestro | Crítica | Alto |
| Historial de precios | NO IMPLEMENTADO | No aparece `price_changes`, `scheduled_price_changes`, etc. | No existe trazabilidad ni reversión por tiempo | Crítica | Alto |
| Programación de precios | NO IMPLEMENTADO | No hay tabla ni rutas de programación | Falta vigencia, horarios, zona horaria y activación automática | Crítica | Alto |
| Cambios masivos | PARCIAL | Importación de productos desde Excel/CSV y sincronización por jobs | No hay previsualización, autorizaciones, rollback y validación de conflictos por negocio | Alta | Alto |
| Listas de precios | NO IMPLEMENTADO | Schema no incluye `price_lists` / `price_rules` | No hay listas por empresa/sucursal/canal/segmento | Alta | Alto |
| Promociones | NO IMPLEMENTADO | No hay `product_promotions` ni motor de prioridad | El `promotion_text` no sustituye un motor de promociones | Crítica | Alto |
| Integraciones de datos | PARCIAL | Importación de productos vía spreadsheet, async import | Faltan ERP/POS/PIM/webhooks con precedencia y auditoría fuerte | Alta | Medio/alto |
| Gestión de etiquetas | IMPLEMENTADO PARCIAL | `labels`, `esl_resource_mappings`, `product_label_bindings` | Se gestiona binding, pero no hay una capa profesional de lifecycle completo | Alta | Medio |
| Multi-proveedor ESL | PARCIAL | `esl_providers`, `esl_connections`, adapter registry | Solo hay ZKong real y simuladores; no certificación multi-proveedor real | Crítica | Alto |
| Aprovisionamiento | PARCIAL | `provisioning.service.js`, `outbox.worker.js`, `reconciliation.service.js` | Se apoya en jobs y outbox, pero no cubre un motor completo de publicación comercial | Alta | Medio/alto |
| Plantillas | PARCIAL | `esl_templates`, `listTemplates`, `assignTemplate` | No hay editor visual ni versionado profesional | Media | Alto |
| Aplicación móvil | NO IMPLEMENTADO | No hay PWA o app móvil dedicada en V2 | No hay una experiencia móvil nativa/cliente para tienda | Media | Alto |
| Dashboard | PARCIAL | `demo.routes.js` reports, health endpoints, dashboard summary | Falta un dashboard comercial completo con KPIs de precios y etiquetas | Media | Medio |
| Auditoría | IMPLEMENTADO PARCIAL | `platform_admin_customer_access_logs`, `esl_operation_logs`, `esl_connection_audit_logs` | Requiere trazabilidad más profunda de cambios de precio y promociones | Alta | Medio |
| Automatizaciones | PARCIAL | `productSync`, outbox, reconciliation | No hay automatizaciones avanzadas de programación/comerciales | Alta | Alto |
| Seguridad | PARCIAL | JWT, bcrypt, rate limits, secret storage | Faltan validaciones políticas más finas y pruebas de producción | Crítica | Medio |

---

## 2. Funcionalidades relevantes detectadas

### 2.1. Funcionalidades que sí existen

- multi-company, roles de usuario, `company_id` por recurso
- provider-neutral product/label binding
- customer/admin portals for V2
- product + label mapping and binding/unbinding
- import/product sync jobs
- outbox + reconciliation + queue health
- ZKong real adapter and local simulator
- access points and templates metadata
- product publication + label refresh

### 2.2. Funcionalidades que faltan para ShelfTalker-like pricing

- precios maestros por empresa/sucursal
- vigencia programada y finalización automática
- historial auditado por cambio
- listas de precios y reglas por canal/segmento
- promociones con prioridad y compatibilidad
- cambios masivos con previsualización y validaciones
- comparación entre sucursales y tiendas
- confirmación de publicación física frente a aceptación API

---

## 3. Mapa de brechas por dominio

### Precios

El repositorio tiene un `Products.price` y flujos de sincronización, pero no:

- `product_prices`
- `price_lists`
- `scheduled_price_changes`
- `price_history`
- `promotion_rules`
- `price_validation_rules`

### ESL / provider

Sí existe:

- `esl_providers`
- `esl_connections`
- `labels`
- `product_label_bindings`
- `esl_templates`
- `esl_access_points`

Pero falta:

- adaptadores reales de Hanshow, Solum, Pricer
- verificación de capacidades por modelo/firmware
- engine de orchestration completo con reintentos para promociones y plantillas

### Operaciones retail

El repo gestiona binding y publicación; no gestiona aún:

- cambios promocionales con prioridad
- liquidaciones
- multibuy/combos
- listas activas por segmentos
- política de precedencia de fuentes externas

---

## 4. Conclusión funcional

V2 ya está muy bien avanzado en la capa técnico-operativa de ESL y en la neutralización de proveedores, pero aún no supera la etapa de “sistema de gestión de precios retail profesional”. La falta principal es esa separación de dominio entre:

1. precio maestro
2. precio de tienda
3. precio publicado
4. precio confirmado

Actualmente el repositorio solo tiene la capa de producto y la publicación de labels; no un modelo completo de pricing como negocio central.
