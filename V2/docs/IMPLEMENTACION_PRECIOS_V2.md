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
