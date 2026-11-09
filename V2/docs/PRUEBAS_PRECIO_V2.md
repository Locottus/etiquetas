# Pruebas Precio V2

## Nuevas pruebas

- `test/prices-routes.test.js`
  - control de permisos por tenant
  - creación de precio por endpoint
  - bloqueo de override en publicación
- `test/price-publication.service.test.js`
  - publicación queda en `publication_requires_verification` cuando hay etiqueta
  - publicación queda en `price_pending` cuando no hay etiqueta
- `test/prices-routes.test.js` (extendido)
  - listado de cambios programados
  - reintento controlado de cambios fallidos

## Ejecución

Desde `V2/apps/backend-v2`:

```bash
npm test -- test/prices-routes.test.js test/price-publication.service.test.js
```

o suite completa:

```bash
npm test
```

## Evidencia reciente

Ejecutado el 2026-11-09:

- `npm test -- test/prices-routes.test.js test/price-publication.service.test.js test/health.test.js`
- Resultado: 12 pruebas, 12 OK, 0 fallos

## Exportaciones XLSX

Se agregó validación backend para exportaciones:

- `test/demo-exports.test.js`
  - `GET /api/v2/admin/exports/products.xlsx`
  - `GET /api/v2/admin/exports/labels.xlsx`
  - `GET /api/v2/customer/exports/products.xlsx`
  - `GET /api/v2/customer/exports/labels.xlsx`

Resultado: endpoints responden `200` y `content-type` de Excel.
