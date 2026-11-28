# MATRIZ_FUNCIONAL_V2.md

## 1. Matriz comparativa Fast-Price V2 vs. referencia funcional

Se utiliza ShelfTalker como referencia funcional y comercial, pero sin suponer detalles internos no publicados. La matriz refleja un diagnóstico basado en evidencia del repositorio V2.

| Funcionalidad | Estado actual | Evidencia en código | Brecha detectada | Prioridad | Esfuerzo |
|---|---|---|---|---|---|
| Multiempresa | IMPLEMENTADO | [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma), [V2/README.md](../../README.md) | Hay aislamiento, pero falta control comercial más avanzado por empresa y rol | Alta | Medio |
| Multisucursal | IMPLEMENTADO PARCIAL | `stores`, `esl_store_mappings`, `company_id` en schema | Falta gestión comercial de precios por sucursal con reglas y permisos avanzados | Alta | Medio |
| Catálogo de productos | PARCIAL | `products`, import products, product sync service | Hay CRUD básico y sincronización, pero no catálogo central avanzado ni atributos financieros completos | Alta | Medio |
| Gestión de precios | IMPLEMENTADO PARCIAL | `product_prices`, `price_lists`, resolución efectiva y publicación por tienda | Faltan reglas comerciales configurables y una publicación masiva de listas | Crítica | Alto |
| Historial de precios | IMPLEMENTADO | `price_history`, historial de listas/promociones y auditoría | Falta UX de reversión/versionado comercial integral | Alta | Medio |
| Programación de precios | IMPLEMENTADO | `scheduled_price_changes`, worker, leases e idempotencia | Falta calendario/visibilidad comercial avanzada | Alta | Medio |
| Cambios masivos | PARCIAL | Importación de productos desde Excel/CSV y sincronización por jobs | No hay previsualización, autorizaciones, rollback y validación de conflictos por negocio | Alta | Alto |
| Listas de precios | IMPLEMENTADO PARCIAL | `price_lists`, `price_list_items`, asignaciones tienda/canal, resolución y UI admin | Falta publicación masiva, reglas y carga masiva/paginada a escala | Alta | Alto |
| Promociones | IMPLEMENTADO PARCIAL | `promotions`, asignaciones, prioridad, estado e historial auditado | `multibuy` y reglas de cesta siguen fuera de alcance | Alta | Medio |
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

- reglas de precio configurables y precedencia de fuentes externas
- publicación masiva con vista previa y seguimiento al activar/cambiar listas
- carga masiva, paginación y gestión de catálogos grandes en listas
- `multibuy`/combos con contexto de cesta y validación de hardware
- cambios masivos con previsualización y validaciones
- comparación entre sucursales y tiendas
- confirmación de publicación física frente a aceptación API

---

## 3. Mapa de brechas por dominio

### Precios

El repositorio conserva `Products.price` como proyección compatible y añade
`product_prices`, historial, programación, promociones y listas de precios. Aún
faltan:

- semántica de negocio para `price_rules`
- motor de validación comercial configurable
- carga y publicación masivas de listas con seguimiento por producto/etiqueta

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

V2 ya separa el dominio de precio base, precio efectivo por tienda, publicación y
confirmación, y ofrece promociones/listas con ciclo de vida auditable. La brecha
principal para un producto comercial maduro es completar:

1. precio maestro
2. precio de tienda
3. precio publicado
4. precio confirmado

Las capacidades nuevas de promociones/listas requieren desplegar sus migraciones
antes de activar el código. Las migraciones 021 y 022 se aplicaron a RDS el
28/11/2026 y `db:audit` pasó todos los controles. La API pública respondió 200
en raíz, readiness y health; Admin y Customer muestran el login V2 y sus proxies
same-origin indican `database: ok`. No se verificaron rutas autenticadas ni
hardware. La activación de listas aún no publica todos los precios
automáticamente; la publicación física sigue siendo un proceso explícito con
confirmación diferenciada.

## 5. Actualización 28/11/2026

Estado basado en código local y pruebas, no en despliegue productivo. La
resolución de listas usa asignación más específica (tienda+canal), prioridad
numérica menor y desempate estable; dentro de una lista, el artículo específico
de tienda prevalece sobre el general. Solo `esl` está conectado al flujo de
publicación. El backend local actualizado está listo y los checks básicos del
servicio público responden 200; falta verificar flujos autenticados de listas y
el ciclo ESL físico para habilitar la función allí.
