# Implementación Precios V2

## Alcance implementado

Se agregó el dominio de precios/promociones en backend V2 con:

- migración SQL `017_pricing_promotions_domain.sql`
- migración SQL `018_price_processing_leases.sql`
- migración SQL `019_pricing_idempotency.sql`
- servicios:
  - `src/prices/price.service.js`
  - `src/promotions/promotion.service.js`
  - `src/price-scheduler/price-schedule.service.js`
  - `src/price-import/price-bulk-update.service.js`
  - `src/price-publication/price-publication.service.js`
- rutas REST:
  - `src/prices/prices.routes.js`
  - `src/prices/price-list.service.js`

## Endpoints habilitados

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
- `GET /api/v2/companies/:companyId/products/:productId/effective-price`
- `POST /api/v2/companies/:companyId/price-publication-events/:eventId/confirm`
- `POST /api/v2/companies/:companyId/prices/scheduled/:scheduleId/cancel`
- `GET /api/v2/companies/:companyId/price-lists`
- `POST /api/v2/companies/:companyId/price-lists`
- `POST /api/v2/companies/:companyId/price-lists/:priceListId/items`
- `POST /api/v2/companies/:companyId/price-lists/:priceListId/assignments`
- `PATCH /api/v2/companies/:companyId/price-lists/:priceListId/status`
- `PATCH /api/v2/companies/:companyId/price-lists/:priceListId/items/:itemId/status`
- `PATCH /api/v2/companies/:companyId/price-lists/:priceListId/assignments/:assignmentId/status`
- `GET /api/v2/companies/:companyId/price-lists/:priceListId/history`

## Exportación Excel (productos y etiquetas)

Se agregó descarga `.xlsx` en backend y consumo en ambos frontends:

- Admin:
  - `GET /api/v2/admin/exports/products.xlsx?companyId=<uuid>`
  - `GET /api/v2/admin/exports/labels.xlsx?companyId=<uuid>`
- Customer:
  - `GET /api/v2/customer/exports/products.xlsx`
  - `GET /api/v2/customer/exports/labels.xlsx`

Los archivos se generan en servidor con `xlsx` y respetan autenticación, rol y alcance tenant.

## Reglas de seguridad aplicadas

- validación de tenant por `companyId` y JWT
- `customer` solo puede operar su propia empresa
- bloqueo de override de `companyId`/`connectionId` desde cliente
- bloqueo de `storeId` en endpoint de publicación

## Publicación ESL

El precio vigente y sus promociones se resuelven antes de publicar. `products.price`
es una proyección compatible, mientras `product_prices` y su historial son la fuente
de negocio.

La publicación crea eventos `publication_processing`, encola el trabajo en la cola
durable multiproveedor y usa la misma ejecución real del adaptador que la
sincronización de productos. Solo al recibir una respuesta válida del proveedor pasa
a `publication_requires_verification`; `published` se reserva para la confirmación
manual de la pantalla física.

## Continuidad operativa (riesgos mitigados)

- Worker de programación de precios habilitado en backend:
  - `V2_PRICE_SCHEDULER_INTERVAL_MS` (default 5000 ms)
  - ejecuta `priceScheduleService.processDue()` en background
  - registra heartbeat en observabilidad como `priceScheduler`
- Endpoints adicionales para operación:
  - `GET /api/v2/companies/:companyId/prices/scheduled`
  - `POST /api/v2/companies/:companyId/prices/scheduled/:scheduleId/retry`
  - `POST /api/v2/companies/:companyId/prices/scheduled/:scheduleId/cancel`

El scheduler usa lease y `FOR UPDATE SKIP LOCKED`, recupera leases vencidos y evita
duplicar una programación cuando hay más de una instancia del backend.

## Idempotencia

Las mutaciones comerciales admiten `Idempotency-Key`. La respuesta completada se
conserva en `pricing_request_receipts`; reutilizar la clave con datos diferentes
devuelve `IDEMPOTENCY_CONFLICT` y una clave en proceso devuelve
`IDEMPOTENT_REQUEST_IN_PROGRESS`.

## Integración del portal cliente

Los endpoints de cambio de precio usados por Customer continúan siendo compatibles,
pero ahora crean registros en `product_prices`, actualizan su historial, proyectan el
precio al producto y encolan los destinos vinculados. Las importaciones también
crean historial de precio cuando cambia el importe.

## Listas por tienda y canal (28/11/2026)

Las listas se crean inactivas. Antes de activarlas deben tener al menos un
artículo activo y una asignación activa. Artículos y asignaciones solo se pueden
modificar con la lista inactiva; las desactivaciones requieren motivo y generan
auditoría con actor y correlación.

La selección es determinista: primero gana la asignación más específica
(tienda+canal sobre una sola dimensión), luego la prioridad numérica menor y
desempates estables. Dentro de la lista, un artículo específico de tienda
prevalece sobre uno general; después se aplica prioridad y vigencia. La
publicación ESL resuelve el importe por tienda antes de encolar cada destino,
incluidos productos compartidos entre sucursales.

La activación de una lista no desencadena una publicación masiva. La publicación
de los precios vigentes debe iniciarse mediante el flujo disponible y
supervisarse por sus eventos. `price_rules` todavía no tiene semántica comercial
implementada; `multibuy` sigue deshabilitado. Aunque se aceptan canales
normalizados, solo `esl` tiene integración de publicación.

La migración 022 contiene asignaciones, prioridades e integridad referencial de
listas. La migración 021 amplía los tipos de entidad admitidos por la auditoría
de promociones/listas. Ambas se aplicaron a `postgres.esl_v2` el 28/11/2026
después de crear un respaldo TLS verificado; `db:migrate` confirmó 011–022 y
`db:audit` pasó todos los controles. El backend local compatible se reconstruyó
y quedó listo. La API pública respondió 200 en raíz, `/ready` y `/health`
después de la actualización del usuario. Admin y Customer cargan su pantalla
login y los proxies same-origin indican `database: ok`; no se probaron las rutas
autenticadas ni hardware ESL, por lo que el flujo comercial aún no está
confirmado integralmente en producción.
