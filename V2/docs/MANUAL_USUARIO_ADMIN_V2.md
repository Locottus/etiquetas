# Manual de Usuario — Administrador V2

## 1) URL oficial

- Portal administrador: https://admin.fast-price.com/

## 2) Acceso

1. Ingresar con usuario y contraseña.
2. Validar que el rol sea administrador.
3. Confirmar empresa objetivo antes de ejecutar acciones de precios, promociones o exportación.

## 3) Módulos principales

- **Users**: gestión de usuarios.
- **Operations**: monitoreo operativo.
- **Provider Connections / Resources**: conexiones, importaciones, templates, media y access points.
- **Prices**: gestión comercial de precios y promociones.

## 4) Gestión de precios y promociones (Prices)

En la vista **Precios**:

- Crear precio por producto/sucursal.
- Programar cambios de precio.
- Ver cambios programados y reintentar fallidos.
- Crear promociones.
- Publicar precio a ESL.
- Revisar eventos de publicación.

## 5) Exportación Excel (Administrador)

En la vista **Precios** se agregaron botones:

- **Exportar productos (Excel)**
- **Exportar etiquetas (Excel)**

Estos descargan archivos `.xlsx` reales desde backend, respetando autenticación y alcance por empresa.

## 6) Validaciones clave

- No usar una empresa equivocada para operaciones masivas.
- No compartir credenciales.
- Verificar estado de publicación: una aceptación de proveedor no implica verificación física en etiqueta.

## 7) Endpoints backend usados por la UI (referencia)

- `GET /api/v2/admin/exports/products.xlsx?companyId=<uuid>`
- `GET /api/v2/admin/exports/labels.xlsx?companyId=<uuid>`

