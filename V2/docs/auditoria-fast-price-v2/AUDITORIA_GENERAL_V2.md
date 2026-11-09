# AUDITORIA_GENERAL_V2.md

## 1. Alcance y delimitación de Fast-Price V2

La versión que corresponde a Fast-Price V2 en este repositorio es la carpeta [V2](../../README.md), no la raíz del proyecto ni los módulos heredados de V1. La evidencia confirma que la obra objetivo es una plataforma multi-proveedor ESL y CRM, con:

- Backend: [V2/apps/backend-v2](../../apps/backend-v2)
- Frontend administrador: [V2/apps/frontend-administrator-v2](../../apps/frontend-administrator-v2)
- Frontend cliente: [V2/apps/frontend-customer-v2](../../apps/frontend-customer-v2)
- Base de datos: [V2/infrastructure/db](../../infrastructure/db)
- Esquema Prisma: [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma)
- Documentación de arquitectura: [V2/README.md](../../README.md), [V2/docs/ARCHITECTURE.md](../ARCHITECTURE.md), [V2/docs/ESL_CRM_V2_ROADMAP.md](../ESL_CRM_V2_ROADMAP.md)

La auditoría se limita exclusivamente a V2 y no incorpora ni reutiliza el código o datos de V1.

---

## 2. Resumen ejecutivo

Fast-Price V2 ha avanzado de forma importante en la capa de arquitectura y coordinación de ESL multi-proveedor. La base tecnológica y la lógica de aislamiento por empresa y conexión están bien planteadas, y la ruta de resolución del destino por `connectionId` persistido es un punto fuerte. El repo incluye un backend Node.js con autenticación JWT, conexiones por empresa, registro de proveedores, capacidades por proveedor, historial de operaciones, outbox, product synchronization jobs y un adaptador real de ZKong.

Sin embargo, el módulo de gestión de precios sigue siendo incompleto frente al objetivo de una plataforma profesional de precios y promociones. La base de datos no tiene tablas de precios maestros, listas de precios, historial financiero, reglas de promoción ni programación avanzada. El precio existe como atributo del producto y se sincroniza a proveedores, pero no como modelo de negocio independiente con auditoría, vigencia y validaciones multi-sucursal.

### Estimación de madurez

Se estima que, respecto al objetivo de una plataforma SaaS comparable con ShelfTalker, V2 ya resuelve aproximadamente 45% a 55% del trabajo necesario. La mayor parte del avance está en:

- arquitectura multi-tenant y multi-proveedor,
- routing por conexión,
- gestión de proveedores y conexiones,
- binding/unbinding de etiquetas,
- sincronización de productos y publicación a ESL,
- observabilidad y auditoría operativa.

La parte que más falta es la capa de negocio de precios, promociones, listas, reglas y trazabilidad histórica.

---

## 3. Evidencias verificadas en el repositorio

### Arquitectura general

- V2 está claramente desarrollado como una plataforma separada: [V2/README.md](../../README.md).
- El backend apunta a un modelo multiempresa y multiproveedor: [V2/docs/ESL_CRM_V2_ROADMAP.md](../ESL_CRM_V2_ROADMAP.md).
- La base de datos está aislada en un esquema dedicado `esl_v2` con configuración de RDS: [V2/infrastructure/db/README.md](../../infrastructure/db/README.md).

### Multi-tenant y multi-provider

- El modelo de dato incluye `companies`, `stores`, `app_users`, `esl_connections`, `esl_store_mappings`, `product_label_bindings` y `esl_providers`: [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma).
- La política de routing explícita dice que la ruta de etiqueta se resuelve por `connectionId` persistido y no por un proveedor por defecto: [V2/docs/ARCHITECTURE.md](../ARCHITECTURE.md).
- El backend además define operaciones de auditoría y lifecycle: [V2/apps/backend-v2/src/production/lifecycle.service.js](../../apps/backend-v2/src/production/lifecycle.service.js), [V2/apps/backend-v2/src/production/lifecycle.routes.js](../../apps/backend-v2/src/production/lifecycle.routes.js).

### Proveedores ESL y adaptadores

- Existe un registry y broker de proveedor: [V2/apps/backend-v2/src/adapters/production-registry.js](../../apps/backend-v2/src/adapters/production-registry.js).
- Existe un adaptador real de ZKong: [V2/apps/backend-v2/src/adapters/zkong/zkong-adapter.js](../../apps/backend-v2/src/adapters/zkong/zkong-adapter.js).
- El esquema de proveedores y capacidades se modela en `esl_providers` y `esl_connections`: [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma).
- La documentación menciona que el alcance real actual es ZKong, con simuladores para pruebas locales: [V2/docs/ESL_CRM_V2_ROADMAP.md](../ESL_CRM_V2_ROADMAP.md).

### Productos y sincronización

- Hay flujo de productos, sincronización y publicación por conexión: [V2/apps/backend-v2/src/production/product-sync.service.js](../../apps/backend-v2/src/production/product-sync.service.js).
- El update de precio se hace como `products.price` y luego se dispara sincronización: [V2/apps/backend-v2/src/production/provisioning.service.js](../../apps/backend-v2/src/production/provisioning.service.js).

### Frontends

- El frontend administrador y cliente existen en dos aplicaciones Angular separadas: [V2/apps/frontend-administrator-v2](../../apps/frontend-administrator-v2) y [V2/apps/frontend-customer-v2](../../apps/frontend-customer-v2).
- El proyecto reconoce que ambos frontends comparten una base de UX, pero mantienen identidad visual propia: [V2/README.md](../../README.md).

---

## 4. Fortalezas clave

1. Arquitectura separada por compañía, conexión y proveedor.
2. Enfoque multi-tenant con `company_id` y `connection_id` en la capa de datos.
3. Resolución de rutas por persistencia, no por cliente.
4. Adaptadores específicos aislados del dominio.
5. Operaciones con auditoría, idempotencia y observabilidad.
6. Product synchronization en cola con retry y worker.
7. Soporte real de ZKong en producción y simuladores para pruebas.
8. APIs con problem details y validación de permisos en backend.

---

## 5. Debilidades clave

1. El módulo de precios no es un subdominio independiente; es un campo del producto.
2. No hay historial de precios, listas de precios, promociones u ordenes de vigencia.
3. No hay programación avanzada de cambios por sucursal, zona horaria ni validación de conflictos.
4. El riesgo de inconsistencias entre precio vigente, precio publicado y precio confirmado físico no está resuelto como modelo de negocio.
5. El alcance real de proveedores queda en ZKong; otros fabricantes aún no están certificados.
6. Plantillas y acces points existen parcialmente, pero no aparecen como un producto completo de gestión visual.
7. El cliente no tiene una experiencia de gestión comercial sofisticada de precios, reglas y campañas.

---

## 6. Evaluación general por área

| Área | Estado | Observación |
|---|---|---|
| Arquitectura general | 4/5 | Muy sólida para un MVP profesional multiproveedor |
| Backend | 4/5 | Buen diseño de routing, auth, provider broker y observabilidad |
| Frontend | 3/5 | Hay dos aplicaciones funcionales, pero no se evidencia una capa comercial completa |
| Base de datos | 4/5 | Define bien entidades de conexión, labels, products y binding |
| Multi-tenant | 3.5/5 | Hay aislamiento por empresa, pero falta madurez de roles y pricing por sucursal |
| Catálogo | 3/5 | Existe producto y sincronización, pero no modelo comercial completo |
| Gestión de precios | 2/5 | Hay precio simple por producto; falta modelo avanzado |
| Historial y programación de precios | 1/5 | No existe modelado robusto |
| Promociones | 1/5 | No cumple el modelo que exige ShelfTalker-like retail |
| ESL multi-vendor | 3/5 | Realmente avanzado para ZKong y neutral, pero aún no para múltiples fabricantes certificados |
| Provisioning engine | 3/5 | Hay motores y jobs, pero no para full retail price orchestration |
| Plantillas | 2/5 | Existen entidades y sincronización, no un sistema visual completo |
| Seguridad | 3.5/5 | Más fuerte que un MVP, pero requiere validación de producción |
| Escalabilidad | 3/5 | Preparado para un piloto, no para un SaaS retail masivo sin más diseño |

---

## 7. Conclusión

V2 está muy bien encaminado como una plataforma bascular de operaciones ESL y neutral provider coordination, pero no está aún en la etapa de convertirse en un sistema completo de gestión de precios y promociones de retail. La diferencia principal no está en la conexión de hardware ni en la infraestructura, sino en la madurez del negocio de precios: la lógica de negocio comercial aún no está modelada ni validada como un dominio independiente.

La recomendación principal es dejar a V2 como base técnica sólida y ejecutar la siguiente fase en el dominio de gestión de precios, historial, promociones, listas por tienda y reglas multi-sucursal, antes de tratar un crecimiento horizontal de proveedores o un despliegue generalista.
