# Manual de Usuario — Cliente V2

## 1) URL oficial

- Portal cliente: https://www.fast-price.com/

## 2) Acceso

1. Ingresar con usuario y contraseña de cliente.
2. Si se usa modo soporte con administrador de plataforma, seleccionar empresa antes de operar.

## 3) Vistas principales

- **Overview**: estado general del workspace.
- **Products**: catálogo de productos y actualización de precio.
- **Labels**: inventario de etiquetas con estado.
- **Bindings**: vinculación/desvinculación producto-etiqueta.

## 4) Operación diaria

- Buscar y filtrar por texto, proveedor, conexión y estado.
- Vincular hasta el límite soportado por lote.
- Desvincular cuando la conexión y capacidades lo permitan.
- Ejecutar sincronización de etiquetas cuando corresponda.

## 5) Exportación Excel (Cliente)

Se agregaron botones en la barra superior para descargar:

- **Exportar productos**
- **Exportar etiquetas**

La descarga genera archivos `.xlsx` reales desde backend con datos del tenant autenticado.

## 6) Buenas prácticas

- Confirmar contexto de empresa antes de cambios o bindings.
- No forzar reintentos manuales múltiples mientras haya operación en curso.
- Reportar errores con hora y acción realizada para trazabilidad.

## 7) Endpoints backend usados por la UI (referencia)

- `GET /api/v2/customer/exports/products.xlsx`
- `GET /api/v2/customer/exports/labels.xlsx`

