# Operacion multiproveedor V2

Estado: 2026-10-31. Implementacion local; requiere despliegue coordinado de la migracion 011 y del backend nuevo.
Actualizacion posterior: el esquema RDS y el contenedor API local fueron actualizados con 011-013. Consultar [auditoria posterior](./AUDITORIA_MULTIPROVEEDOR_2026-10-31.md) para evidencia vigente; las notas de validacion local anteriores son historicas.

## Flujo del cliente

El cliente selecciona productos y etiquetas, cambia precios o pulsa **Actualizar etiquetas**. No escoge APIs, credenciales ni destinos.

La accion global del cliente se limita a productos con etiquetas vinculadas o pendientes en cada destino y admite diez solicitudes por empresa/minuto. No republica innecesariamente todos los productos del catalogo. Administrator puede solicitar la sincronizacion completa del catalogo.

- La empresa procede de su sesion autenticada; los overrides de empresa o proveedor se rechazan.
- Cada etiqueta conserva su conexion y su identidad externa. Codigos visibles iguales en conexiones distintas no son la misma etiqueta.
- Un producto de sucursal se publica en las conexiones mapeadas a esa sucursal. Un producto general de empresa se publica en todas sus sucursales mapeadas.
- La actualizacion de precio y sus trabajos se guardan en la misma transaccion.
- La cola envia cada producto al adaptador de su conexion y refresca solamente las etiquetas vinculadas en esa conexion y tienda externa.
- Una vinculacion confirmada agenda tambien la sincronizacion del catalogo vigente, evitando dejar precios antiguos tras una operacion concurrente.
- Pendiente, aceptado por el proveedor y requiere atencion son estados distintos. Una respuesta de la API del fabricante no es una confirmacion de pantalla fisica.

## Configuracion en Administrator

1. En **Conexiones de proveedor**, crear la empresa y las sucursales con sus codigos comerciales, por ejemplo `DAMAS-CENTRO`.
2. Elegir un proveedor real instalado y crear cada conexion/cuenta por separado. Los adaptadores nuevos instalados pueden registrarse en el catalogo desde esta misma pantalla.
3. Configurar los campos y secretos del adaptador. Las contrasenas o tokens nunca se devuelven al navegador y los campos secretos se vacian al enviar.
4. Probar cada conexion y descubrir sus tiendas externas.
5. Asociar la tienda de cada fabricante a la **misma sucursal de la empresa**, no crear una sucursal por fabricante para representar el mismo local.
6. Importar el catalogo una vez por empresa y sucursal. La importacion de productos no selecciona proveedor; la de etiquetas necesita su conexion propietaria.
7. Revisar **Actualizar etiquetas** para consultar destinos, errores y reintentar trabajos agotados. Es posible deshabilitar una conexion sin cambiar las rutas de sus etiquetas.

El descubrimiento de una conexion no reemplaza datos canonicos de productos existentes. Las importaciones del ERP/archivo y la edicion de precios son las escrituras explicitas del catalogo.

Cambiar la cuenta o la identidad de una conexion con tiendas/inventario asociado se rechaza. Crear otra conexion y realizar un alta verificada; cambiar una conexion no convierte hardware de un fabricante en hardware de otro. La reasignacion sintetica del simulador no se ofrece como migracion fisica de produccion.

Las sucursales antiguas duplicadas no se fusionan automaticamente. Revisar sus productos, inventario y vinculaciones antes de cualquier reorganizacion de datos.

## Cola durable

`esl_product_sync_jobs` conserva una fila por empresa/producto/conexion/tienda externa y una revision del estado deseado. Estados: `queued`, `leased`, `synced`, `failed`.

- El worker corre cada dos segundos; una caida no elimina los trabajos.
- Una actualizacion que llega mientras hay un envio pendiente incrementa la revision. El envio anterior no puede marcar la revision nueva como completada.
- Hay leases, exclusion mutua por trabajo y backoff acotado. Tras ocho intentos el destino queda en `failed`, visible en Administrator.
- Cada intento revalida empresa, sucursal, conexion, proveedor, mapeo y capacidades. No publica por una cuenta deshabilitada.
- Solo se reintentan automaticamente publicaciones declaradas idempotentes por el adaptador. Vincular/desvincular mantiene su outbox y reconciliacion independiente; un resultado desconocido no se reenvia a ciegas.
- Los trabajos esperan si el producto tiene una vinculacion pendiente en esa conexion.
- La reconciliacion rechaza inventarios truncados y puede recuperar reservas sincronas abandonadas tras el periodo de gracia.

## API neutral

| Ruta bajo `/api/v2` | Uso |
| --- | --- |
| `POST /customer/product-sync` | Solicitar actualizacion de todos los destinos de la empresa autenticada |
| `GET /customer/product-sync` | Progreso agregado sin configuracion de proveedores |
| `PUT /customer/products/:id/price` | Guardar precio y agendar destinos atomicamente |
| `POST /admin/companies/:id/import-file/products?storeId=...&commit=true&sync=true` | Importar una vez por sucursal y agendar todas sus conexiones |
| `GET /admin/connection-providers` | Catalogo real con esquemas de configuracion/secretos, nunca valores secretos |
| `GET/POST /admin/companies/:id/stores` | Consultar/crear sucursales canonicas |
| `POST /admin/companies/:id/connections/:id/stores` | Asociar `{externalStoreId,storeId}` |
| `PATCH /admin/companies/:id/connections/:id` | Habilitar/deshabilitar con `{enabled}` |
| `GET/POST /admin/companies/:id/product-sync` | Estado detallado/solicitar sincronizacion |
| `POST /admin/companies/:id/product-sync/retry` | Reintentar destinos agotados |

La importacion antigua por conexion sigue disponible y delega en el flujo neutral en produccion. Las consultas de access points, templates y media aceptan `connectionId` para acotar recursos de una sucursal compartida.

## Daemon de DAMAS

Configurar empresa y sucursal, no un proveedor destino. El daemon envia a la ruta neutral y muestra los destinos guardados en cola. Solo ejecuta el post-sync SQL despues de una importacion confirmada, sin errores y con destinos persistidos. Esto confirma entrega durable al backend, no que todos los fabricantes o pantallas hayan completado la actualizacion. Una interrupcion posterior se atiende desde la cola, sin volver a depender del indicador de pendientes del ERP.

## Despliegue en RDS

No aplicar el cambio de indice mientras el backend antiguo atiende trafico: sus comandos `ON CONFLICT` usan la clave anterior.

1. Respaldar el esquema/base y verificar el procedimiento de restauracion. Conservar la imagen anterior y preparar una imagen de compatibilidad para rollback si fuese necesaria.
2. En `V2/apps/backend-v2`, ejecutar `npm run db:migrate`. Es una consulta de solo lectura y muestra si la migracion esta registrada.
3. Detener todas las instancias API/workers V2 y cerrar trafico de escritura.
4. Ejecutar `npm run db:migrate -- --apply`. La migracion es transaccional, repetible y registra un checksum normalizado para Windows/Linux. Se rechaza si hay otras sesiones API V2.
5. Regenerar Prisma/compilar y desplegar el backend nuevo, ambos portales y el daemon. El arranque del backend comprueba que existe la tabla de cola.
6. Comprobar readiness, usuarios/tenant, mapeos de sucursal, habilitacion, pendientes y errores antes de abrir trafico.
7. Realizar un piloto autorizado con etiquetas fisicas; verificar precio visible, fallo parcial y recuperacion.

No usar `db:init` para actualizar un esquema existente. No borrar mapeos ni reservas para resolver errores. Un rollback de aplicacion no permite eliminar la migracion o sus datos; el binario de retorno debe ser compatible con la nueva clave por tienda.

## Limites de certificacion

El fabricante real instalado sigue siendo ZKONG. Las pruebas PostgreSQL ejercitan dos adaptadores distintos mediante dobles de contrato; no certifican un segundo fabricante fisico. Cada fabricante adicional necesita su API, driver instalado, esquemas, identidad de conexion, publicacion idempotente, refresco, descubrimiento completo y pruebas con su infraestructura.

La declaracion `productPublicationIdempotent: true` es un compromiso del adaptador, no una suposicion del broker. `connectionIdentity(config)` debe identificar la cuenta/red, excluyendo ajustes operativos que puedan cambiar sin mover inventario. Si falta, cualquier cambio de configuracion se considera cambio de identidad cuando hay inventario.

La asignacion de templates y access points, el aprovisionamiento radio de hardware, LCD/video y los acuses fisicos de pantalla no se inventan ni se simulan como funciones reales. Mantener las capacidades y el alcance del piloto explicitos. Alertas de despliegue, backups y certificacion fisica siguen siendo tareas operativas.

## Evidencia de validacion local

- Backend: 141 pruebas aprobadas, incluidas 23 comprobaciones de integracion PostgreSQL. Se usaron esquemas temporales en un contenedor desechable, no el esquema de aplicacion de RDS.
- Administrator: 78 pruebas; Customer: 31; daemon C#: 5; SDK/contratos: 6. Total: 261 pruebas aprobadas.
- Ambos portales compilan en produccion sin avisos de presupuesto. Auditoria npm de dependencias de produccion: cero vulnerabilidades reportadas.
- PostgreSQL comprobo dos adaptadores distintos mediante dobles, fallo parcial, reintento, mismo codigo visible en cuentas distintas, producto global en varias tiendas, actualizaciones concurrentes, bloqueo de conexiones deshabilitadas, reconciliacion concurrente y migracion repetible desde la clave anterior.
- Navegador: autenticacion local, creacion de empresa/sucursal/cliente, importacion neutral y cambio de precio sin datos de enrutamiento. Se verificaron controles en escritorio y en 390 x 844 sin desbordamiento horizontal.
- API local de revision: readiness HTTP 200. La solicitud global de Customer contiene `{}`; sin etiquetas vinculadas responde `not_configured` y muestra un aviso en vez de exito ficticio.
- RDS: conexion de solo lectura verificada con TLS y esquema `esl_v2`; migracion 011 consultada como pendiente. No se modificaron sus tablas, cuentas ni etiquetas. No se contactaron fabricantes ni etiquetas fisicas durante esta validacion.

Los portales de revision usan `http://127.0.0.1:4204` y `http://127.0.0.1:4205`, con el proxy `V2/scripts/proxy.local.cjs` hacia la API local `127.0.0.1:5004`. Son instancias de datos desechables, separadas de RDS y de los servicios existentes. Sus claves de proceso son efimeras y no deben utilizarse como configuracion de produccion.