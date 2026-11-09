# Implementación Precios V2

## Alcance implementado

Se agregó el dominio de precios/promociones en backend V2 con:

- migración SQL `017_pricing_promotions_domain.sql`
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

La publicación no marca estado final como `published` por aceptación del proveedor.
Se registra `publication_requires_verification` hasta confirmación externa.

## Continuidad operativa (riesgos mitigados)

- Worker de programación de precios habilitado en backend:
  - `V2_PRICE_SCHEDULER_INTERVAL_MS` (default 5000 ms)
  - ejecuta `priceScheduleService.processDue()` en background
  - registra heartbeat en observabilidad como `priceScheduler`
- Endpoints adicionales para operación:
  - `GET /api/v2/companies/:companyId/prices/scheduled`
  - `POST /api/v2/companies/:companyId/prices/scheduled/:scheduleId/retry`
