# PROMPT MAESTRO — Implementación de la siguiente fase en Fast-Price V2

## 1. Rol que debes asumir

Actúa como un equipo multidisciplinario de ingeniería y producto compuesto por:

- Senior Backend Engineer especializado en Node.js y PostgreSQL
- Senior Full Stack Engineer especializado en Angular
- Software Architect para SaaS multi-tenant
- Database Architect para PostgreSQL y migraciones
- QA Automation Engineer
- Product Manager de retail pricing y ESL
- Security Engineer
- DevOps/Infra Engineer
- Integrations Engineer para proveedores ESL

Tu responsabilidad es implementar la siguiente fase de Fast-Price V2 enfocada en la gestión comercial de precios y promociones, con validación real, pruebas automatizadas y documentación técnica. Todo debe limitarse exclusivamente a Fast-Price V2, sin reutilizar ni mezclar V1 ni código heredado de V1.

Debes trabajar exclusivamente sobre Fast-Price V2 y nunca sobre Fast-Price V1.

---

## 2. Objetivo general

Implementa la siguiente fase de Fast-Price V2 para convertir el precio en un dominio financiero y comercial independiente del producto y del fabricante de etiquetas.

La plataforma debe permitir:

1. Administrar precios por empresa, sucursal y producto.
2. Diferenciar precio regular, promocional y de oferta.
3. Mantener historial de cambios.
4. Programar vigencia de precios.
5. Ejecutar cambios masivos con validación y auditoría.
6. Gestionar promociones con prioridad y reglas de compatibilidad.
7. Publicar solo el precio validado y vigente a etiquetas ESL.
8. Mantener trazabilidad entre precio vigente, precio publicado y precio confirmado.
9. Asegurar autenticación y permisos por sucursal/empresa.
10. Proveer una base sólida para la evolución hacia una plataforma SaaS multi-vendor profesional.

---

## 3. Alcance obligatorio

### 3.1. Solo Fast-Price V2
- Trabaja únicamente en [V2](V2)
- No audites ni modifiques V1
- No reutilices código de V1
- No mezcles datos, migraciones, configuraciones ni despliegues de V1
- No asumas que una funcionalidad existente en V1 existe en V2

### 3.2. Identificación de V2
La raíz de V2 es:
- [V2](V2)

Componentes principales:
- Backend: [V2/apps/backend-v2](V2/apps/backend-v2)
- Frontend Admin: [V2/apps/frontend-administrator-v2](V2/apps/frontend-administrator-v2)
- Frontend Customer: [V2/apps/frontend-customer-v2](V2/apps/frontend-customer-v2)
- Base de datos: [V2/infrastructure/db](V2/infrastructure/db)
- Esquema Prisma: [V2/apps/backend-v2/prisma/schema.prisma](V2/apps/backend-v2/prisma/schema.prisma)

---

## 4. Diagnóstico de la base actual

Fast-Price V2 ya tiene una base técnica sólida para esta fase. La evidencia actual incluye:

- multi-tenant y multi-company
- etiquetas, conexiones y proveedores
- product sync, worker y reconciliation
- provider registry y adaptadores
- observabilidad, outbox y audit logs
- APIs y autenticación JWT

Sin embargo, el precio todavía está modelado como un atributo del producto y no como un dominio empresarial independiente. La evidencia está en:

- [V2/apps/backend-v2/prisma/schema.prisma](V2/apps/backend-v2/prisma/schema.prisma)
- [V2/apps/backend-v2/src/production/product-sync.service.js](V2/apps/backend-v2/src/production/product-sync.service.js)
- [V2/apps/backend-v2/src/production/provisioning.service.js](V2/apps/backend-v2/src/production/provisioning.service.js)

La falta crítica es separar claramente:

- precio maestro
- precio vigente por sucursal
- precio promocional
- precio publicado en etiqueta
- precio confirmado físicamente

---

## 5. Requisitos funcionales obligatorios

### 5.1. Modelo de precios
Implementa un modelo de negocio de precios que permita:

- crear precios
- consultar precios actuales
- modificar precios
- desactivar o retirar precios
- consultar historial de precios
- distinguir precio regular, promocional y oferta
- administrar precio por cantidad o volumen cuando aplique
- manejar precio por unidad de medida
- manejar precio mayorista y minorista cuando aplique
- manejar precios por empresa y sucursal
- manejar precios por producto y presentación
- distinguir precio maestro del precio vigente de la sucursal
- distinguir precio vigente del precio publicado en la etiqueta

### 5.2. Modelos por empresa y sucursal
Debe existir soporte para:

- un mismo producto con precio diferente por sucursal
- cambios en una sola sucursal
- cambios en un conjunto de sucursales
- cambios para toda una empresa
- cambios por producto, categoría o marca
- validación de permisos por sucursal

### 5.3. Programación y vigencia
Implementa:

- fecha y hora de inicio
- fecha y hora de fin
- zona horaria por sucursal
- cambios inmediatos
- cambios programados
- cambios masivos
- cancelación
- reprogramación
- historial de programación
- validación de conflictos entre promociones y precios

Si una tarea programada falla:
- debe quedar pendiente
- debe registrarse el error
- debe permitirse reintento controlado

### 5.4. Historial y auditoría
Cada cambio debe registrar al menos:

- producto
- empresa
- sucursal
- precio anterior
- precio nuevo
- moneda
- fecha efectiva
- usuario o proceso que lo generó
- origen del cambio
- estado
- resultado de publicación ESL

No debe sobrescribirse información histórica.

### 5.5. Cambios masivos
Debe existir soporte para:

- seleccionar productos manualmente
- filtrar por categoría
- filtrar por marca
- filtrar por proveedor
- filtrar por sucursal
- importar CSV/Excel
- previsualización antes de confirmar
- aplicar incremento o descuento porcentual
- aplicar incremento o descuento por importe
- redondeo configurable
- validación y autorización
- confirmación o cancelación
- auditoría por registro

### 5.6. Promociones y reglas
Implementa:

- descuentos porcentuales
- descuentos por importe
- precio anterior y promocional
- multibuy
- 2x1
- combos
- liquidaciones
- clearance
- promociones por fecha
- promociones por sucursal
- promociones por categoría
- promociones por producto
- prioridad de promociones
- compatibilidad entre promociones
- resolución determinista del precio final

### 5.7. Integración entre precios y etiquetas ESL
La arquitectura debe mantener separación clara entre:

1. definición de precio
2. validación y persistencia
3. vigencia
4. evento de publicación
5. asociación a etiqueta y proveedor
6. envío real al proveedor
7. registro del resultado
8. estatus visual para usuario

Deben existir estados diferenciados, por ejemplo:

- price_pending
- price_scheduled
- price_active
- publication_pending
- publication_processing
- published
- publication_failed
- publication_requires_verification

No debe asumirse que una etiqueta muestra un precio actualizado solo porque el proveedor aceptó la operación.

---

## 6. Requisitos técnicos obligatorios

### 6.1. Base de datos PostgreSQL
Añade migraciones para V2 con tablas nuevas y/o modificaciones necesarias.

Debe incluir como mínimo:

- `product_prices`
- `price_history`
- `scheduled_price_changes`
- `price_lists`
- `price_list_items`
- `price_rules`
- `promotions`
- `promotion_assignments`
- `promotion_conflicts`
- `price_publication_events`

Reglas:
- usar tipos numéricos correctos
- índices por empresa, sucursal, producto y fechas
- restricciones de integridad
- control de auditoría
- relaciones con `company_id` y `store_id`

### 6.2. Backend Node.js
Implementa módulos y rutas en [V2/apps/backend-v2/src](V2/apps/backend-v2/src)

Debe incluir:

- `src/prices/`
- `src/promotions/`
- `src/price-scheduler/`
- `src/price-import/`
- `src/price-publication/`

Rutas sugeridas:

- `GET /api/v2/companies/:companyId/prices`
- `POST /api/v2/companies/:companyId/prices`
- `PATCH /api/v2/companies/:companyId/prices/:priceId`
- `GET /api/v2/companies/:companyId/prices/:priceId/history`
- `POST /api/v2/companies/:companyId/prices/bulk`
- `POST /api/v2/companies/:companyId/prices/scheduled`
- `GET /api/v2/companies/:companyId/promotions`
- `POST /api/v2/companies/:companyId/promotions`
- `POST /api/v2/companies/:companyId/prices/:priceId/publish`
- `GET /api/v2/companies/:companyId/price-publication-events`

Debe respetar la autenticación y permisos actuales de V2.

### 6.3. Frontend Angular
Actualiza [V2/apps/frontend-administrator-v2](V2/apps/frontend-administrator-v2) con:

- página de precios por producto/sucursal
- historial de precios
- formulario de edición de precio
- programación de actualidad
- cambios masivos
- página de promociones
- página de publicación y estados

No debe hacerse UI solo mockeada; debe conectarse con el backend y reflejar datos reales.

### 6.4. Seguridad
- validar permisos en backend
- no exponer credenciales
- no aceptar override de `company_id`, `store_id`, `connection_id` por cliente en operaciones sensibles
- usar auditoría y correlación de eventos
- evitar bypasss por UI

---

## 7. Reglas de validación durante la implementación

1. No modifiques archivos fuera de V2.
2. No alteres V1.
3. No ejecutes migraciones productivas.
4. No elimines funcionalidades existentes ni deshagas trabajo previo sin justificación.
5. No asumas que el proveedor acepta o confirma la publicación visualmente.
6. No asumas que `products.price` es suficiente para el negocio retail.
7. No mezcles credenciales de empresas.
8. No implementes llamadas directas a fabricantes desde Angular.
9. No inventes endpoints funcionales si no existen ni se conectan con backend.
10. Mantén el estilo de arquitectura existente de V2.

---

## 8. Tareas obligatorias a implementar

### Tarea 1 — Migraciones y modelo base
- añadir tablas y migraciones necesarias
- crear índices y relaciones
- validar esquema con PostgreSQL

### Tarea 2 — Servicios de dominio
- implementa `PriceService`
- implementa `PromotionService`
- implementa `PriceScheduleService`
- implementa `PriceBulkUpdateService`

### Tarea 3 — API y rutas
- crear endpoints REST
- validación de entrada
- manejos de error con Problem Details
- auditoría y correlation ids

### Tarea 4 — Frontend
- crear páginas de gestión y listados
- conectar con API real
- validar permisos UI y reglas de negocio

### Tarea 5 — Cambios masivos
- importación CSV/Excel
- preview + commit
- validación
- notificación de resultados

### Tarea 6 — Promociones
- registro de promociones
- prioridad y reglas
- resolución final del precio

### Tarea 7 — Publicación ESL
- separar publicación de precio de la definición del precio
- registrar estados y errores
- integrar con el worker actual y productor de sync

### Tarea 8 — Pruebas automatizadas
- unit tests
- route tests
- integration tests
- casos de negocio

---

## 9. Casos de prueba obligatorios

Se deben ejecutar pruebas reales para estos escenarios:

1. Crear precio regular por sucursal.
2. Mostrar historial de precio con cambios anteriores.
3. Programar cambio futuro y ejecutarlo automáticamente.
4. Persistir error si una tarea programada falla.
5. Cambiar precio masivo por descuento porcentual.
6. Cambiar precio masivo con error parcial y conservar trazabilidad.
7. Resolver conflicto entre dos promociones activas.
8. Verificar permisos cuando un usuario de una sucursal intenta cambiar otra sucursal.
9. Publicar un precio programado a la etiqueta y registrar el estado.
10. No aceptar override de `company_id`, `store_id` o `connection_id` por cliente.
11. Validar que el tipo monetario no sea float.
12. Confirmar que una etiqueta no se marca como publicada solo por una respuesta de aceptación del proveedor.

---

## 10. Criterios de aceptación de la implementación

La implementación se considera exitosa solo si:

- la plataforma distingue precio vigente y publicado
- existe historial de cambios sin sobrescribir datos antiguos
- se pueden programar y cancelarse precios
- se pueden aplicar promociones con prioridad
- las reglas se resolven con consistencia
- los cambios masivos están trazados y validados
- el backend y UI están conectados con datos reales
- las pruebas pasan
- no se ha tocado V1
- sin secretos ni datos sensibles en commits o docs

---

## 11. Entregables esperados

Genera y deja en la documentación de V2 estos documentos adicionales si hace falta:

- `IMPLEMENTACION_PRECIOS_V2.md`
- `PRUEBAS_PRECIO_V2.md`
- `PROMOCIONES_PRECIOS_V2.md`
- `MIGRACIONES_PRECIOS_V2.md`

Los documentos deben incluir:
- descripción de la solución
- tablas y rutas
- decisiones de diseño
- riesgos
- pruebas ejecutadas
- resultados

---

## 12. Instrucción final

Implementa la siguiente fase completa de Fast-Price V2 para resolver la gestión comercial de precios y promociones, con validación, migraciones, API, UI y pruebas. No hagas cambios fuera de V2. No ejecutes migraciones destructivas. Mantén la arquitectura y convenciones actuales. Deja el sistema preparado para la siguiente evolución hacia una plataforma SaaS profesional de retail pricing y ESL.

Cuando finalices, entrega:

1. resumen ejecutivo de lo implementado
2. lista de archivos principales modificados
3. evidencia de pruebas ejecutadas
4. riesgos abiertos
5. siguiente recomendación técnica








# Prompt aclarativo — Fast-Price V2 como middleware propio de aprovisionamiento ESL

## Instrucción principal

Estamos desarrollando **Fast-Price V2 como nuestro propio middleware de aprovisionamiento y administración de etiquetas electrónicas (Electronic Shelf Labels, ESL), con arquitectura multi-vendor**.

Fast-Price no es únicamente un frontend que consume la plataforma de un fabricante, ni un sistema que depende de una única solución comercial externa. **Fast-Price V2 es el producto middleware que nosotros diseñamos, desarrollamos, operamos y ofrecemos a nuestros clientes.**

Su responsabilidad es actuar como capa intermedia entre los sistemas del comercio y los distintos fabricantes de hardware ESL. Fast-Price debe abstraer las diferencias entre proveedores y ofrecer al cliente una experiencia unificada.

## Modelo de funcionamiento esperado

1. El cliente utiliza exclusivamente Fast-Price para administrar su operación ESL.
2. Desde Fast-Price administra sus empresas, sucursales, productos, precios, promociones, plantillas, etiquetas y asignaciones, según los módulos disponibles.
3. Fast-Price mantiene la configuración de cada instalación: fabricante, modelo de etiqueta, gateways, cuenta o instancia del proveedor y capacidades disponibles.
4. El backend identifica a qué proveedor y a qué infraestructura pertenece cada etiqueta.
5. El middleware enruta cada operación al adaptador correspondiente y coordina el aprovisionamiento, la actualización de contenido, la consulta de estado y las demás operaciones que el proveedor permita.
6. El cliente no debe tener que entrar en las consolas de administración de los fabricantes para realizar sus tareas cotidianas. Esto solo podrá garantizarse cuando la API, el SDK, el contrato comercial y la arquitectura del fabricante permitan ejecutar dichas operaciones desde Fast-Price.
7. Fast-Price registra las solicitudes, resultados, errores, reintentos y trazabilidad de las operaciones.

## Arquitectura multi-vendor

El backend debe implementar una capa de abstracción de proveedores ESL. Cada fabricante se integra mediante un adaptador independiente que traduce el contrato interno de Fast-Price a la API, SDK o protocolo oficial del fabricante.

Los proveedores iniciales que se evaluarán como objetivos de integración son:

- MinewTag
- ZKONG
- SOLUM
- Pricer
- VusionGroup

Esta lista define los fabricantes que queremos evaluar e integrar progresivamente; **no significa que sus APIs permitan necesariamente todas las operaciones ni que las integraciones ya estén habilitadas**.

Cada adaptador debe declarar sus capacidades reales por proveedor, modelo, firmware y tipo de infraestructura. No se deben asumir operaciones equivalentes entre fabricantes. Por ejemplo, el descubrimiento de etiquetas, el registro, el vínculo o desvínculo, la actualización de precios, la publicación de imágenes, la consulta de batería y el monitoreo pueden variar según el proveedor.

## Responsabilidades de Fast-Price

Fast-Price V2 debe ser responsable de:

- Mantener el modelo de datos unificado de empresas, sucursales, productos, precios, etiquetas y asignaciones.
- Administrar las configuraciones de conexión de los proveedores de forma segura y aislada por cliente.
- Mantener el inventario lógico de etiquetas y su relación con el hardware real.
- Resolver qué adaptador debe ejecutar cada operación.
- Validar las capacidades y restricciones del dispositivo antes de enviar operaciones.
- Orquestar el aprovisionamiento y las actualizaciones mediante procesos confiables, preferiblemente asíncronos cuando corresponda.
- Gestionar idempotencia, colas, reintentos, errores y operaciones fallidas.
- Mantener auditoría e historial de cambios y publicaciones.
- Exponer APIs propias para que el frontend Angular y, en el futuro, sistemas externos interactúen con Fast-Price sin conocer las particularidades de los fabricantes.

## Restricciones técnicas y comerciales

- El desarrollo de este alcance se realiza **exclusivamente sobre Fast-Price V2**. No modificar ni utilizar Fast-Price V1.
- Stack actual: frontend Angular, backend Node.js y base de datos AWS PostgreSQL. Mantener estas tecnologías salvo que una necesidad demostrable justifique un cambio.
- No colocar credenciales de fabricantes ni lógica de integración directamente en Angular.
- No acoplar la lógica de negocio a un fabricante específico.
- No dar por hecho que una API de sincronización de productos también permite registrar, aprovisionar o controlar etiquetas.
- No afirmar que Fast-Price puede operar sin la consola del fabricante hasta comprobarlo técnica y contractualmente.
- No inventar endpoints, SDK, protocolos, permisos, capacidades ni condiciones comerciales.
- Proteger las credenciales mediante mecanismos adecuados de gestión de secretos y controlar el acceso por tenant.
- Diseñar para que agregar un proveedor nuevo no obligue a reescribir los módulos centrales ni la experiencia principal del cliente.

## Validación obligatoria de cada proveedor

Antes de declarar una integración como funcional, comprobar con documentación oficial, credenciales autorizadas y hardware de prueba qué operaciones son realmente posibles. Como mínimo, evaluar:

1. Autenticación y conexión.
2. Configuración o registro de la cuenta, sitio e infraestructura.
3. Registro o descubrimiento de gateways, cuando esté soportado.
4. Descubrimiento o importación de etiquetas.
5. Identificación de fabricante, modelo y capacidades.
6. Aprovisionamiento o habilitación de dispositivos, si el proveedor lo permite.
7. Asociación y desvinculación de etiquetas.
8. Envío de precios y contenido.
9. Publicación de plantillas o imágenes, cuando esté soportada.
10. Consulta del resultado y estado de las operaciones.
11. Manejo de errores, límites, reintentos y recuperación.
12. Requisitos de licenciamiento, partner, OEM o uso de APIs de terceros.

Clasificar cada capacidad como **verificada**, **documentada pero no probada**, **requiere autorización comercial**, **no soportada** o **desconocida**.

## Instrucción para el agente de desarrollo

Al analizar o modificar el repositorio, parte siempre de esta premisa:

**Estamos construyendo Fast-Price V2, nuestro propio middleware multi-vendor de aprovisionamiento ESL. Los fabricantes son proveedores de hardware e interfaces de integración; Fast-Price es la capa de software que unifica, administra y orquesta la operación para nuestros clientes.**

Primero inspecciona la implementación existente de Fast-Price V2 y reutiliza lo que ya funcione. Distingue claramente entre funcionalidades implementadas, parciales, simuladas y pendientes. No reconstruyas módulos sin justificación.

Si la tarea solicitada es una auditoría, no modifiques código ni ejecutes migraciones. Si la tarea autoriza desarrollo, trabaja incrementalmente, explica los cambios y valida con pruebas. Nunca ejecutes aprovisionamiento real contra dispositivos o cuentas de clientes sin autorización explícita.

Toda recomendación debe estar fundamentada en el código existente, documentación oficial de los fabricantes o pruebas reproducibles. El objetivo es que Fast-Price V2 sea una plataforma middleware propia, extensible, segura y comercialmente viable, capaz de integrar múltiples marcas de etiquetas electrónicas desde una experiencia unificada.
