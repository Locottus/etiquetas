# Bitácora de implementación: Operaciones V2

Fecha: 2026-10-22

## Estado

Implementación completa y validada. La vista `/#/admin/operations` ya funciona como consola de historial operacional de solo lectura para `platform_admin`. La administración de empresas y conexiones permanece en **Conexiones de proveedor**.

## Entregado

- Consulta paginada, con filtros y orden aplicados en el servidor: texto, estado, empresa, proveedor y fechas; orden por inicio, empresa, proveedor, tipo o estado.
- Filtros con parámetros validados, límites acotados, orden SQL allowlist y ajuste de offset cuando el total cambia.
- Detalle de operación sin `message` ni `redacted_payload`, con tiempos, intentos, resultado y correlación.
- Copia explícita del ID de correlación, con confirmación o error.
- Conciliación individual de operaciones ambiguas `bind`/`unbind`, con confirmación previa y consulta del estado externo; no vuelve a ejecutar la operación.
- Estado de la outbox: queued, leased, dead, done, reintentos, trabajos programados, habilitación del worker, intervalo, última ejecución y último error.
- Listado de empresas activas en el endpoint de administración de producción.
- Traducciones ES/EN/FR/PT y README del administrador/backend actualizados.
- Pruebas del API, worker, servicio frontend, filtros/paginación y conciliación.

## Rutas añadidas o ampliadas

- `GET /api/v2/admin/operations`
- `GET /api/v2/admin/operations/filters`
- `GET /api/v2/admin/operations/queue-health`
- `GET /api/v2/admin/operations/:operationId`
- `POST /api/v2/admin/operations/:operationId/reconcile`
- `GET /api/v2/admin/companies` (producción)

Todas las rutas de Operaciones requieren autenticación de administrador de plataforma.

## Validación realizada

- `V2/apps/frontend-administrator-v2`: `npm test` — 76 pruebas aprobadas.
- `V2/apps/frontend-administrator-v2`: `npm run build` — compilación de producción correcta.
- `V2/apps/frontend-customer-v2`: `npm test` — 28 pruebas aprobadas.
- `V2/apps/frontend-customer-v2`: `npm run build` — compilación de producción correcta.
- `V2/apps/backend-v2`: `npm test` contra AWS RDS — 130 pruebas aprobadas, 0 fallidas, 0 omitidas. La integración utilizó un esquema temporal aislado y confirmó su eliminación al terminar; no se modificó `esl_v2`.
- La prueba de reintentos de outbox valida dos entregas del worker y tres llamadas al proveedor: el segundo intento puede publicar el producto y repetir el bind de forma segura antes de completar la operación.
- API Docker: `/api/v2/health` y `/api/v2/ready` respondieron HTTP 200; la ruta administrativa protegida respondió HTTP 401 sin sesión, como corresponde.
- En la primera comprobación, antes del restablecimiento solicitado, el inicio de sesión de administrador devolvió HTTP 401.
- Restablecimiento de contraseña solicitado para la cuenta administradora existente: completado en RDS con el script transaccional; el hash se verificó y las sesiones anteriores quedaron revocadas. La contraseña no se guardó en el repositorio ni en esta bitácora.
- Para validar el código local, se reconstruyó únicamente el contenedor API de Docker con destino RDS (TLS `verify-full`, esquema `esl_v2`). Durante las comprobaciones se desactivaron temporalmente la reconciliación periódica y el worker de operaciones asíncronas; al finalizar se restauró la configuración original del contenedor (`V2_RECONCILE_INTERVAL_MS=300000`, `V2_ASYNC_OPERATIONS=false`).
- Desde el frontend administrador, el login real pasó; Resumen y Operaciones cargaron. Operaciones mostró 35 registros de RDS con tamaño de página 50, el detalle abrió, el orden limpió el detalle, `succeeded` devolvió 35 registros y `failed` mostró estado vacío. Filtros, estado de cola y empresas respondieron correctamente; la cola se muestra deshabilitada según configuración.
- La API autenticada respondió correctamente en `/auth/me`, historial, filtros, estado de cola y empresas. La ruta administrativa sin token continúa respondiendo HTTP 401.
- El frontend cliente cargó y autenticó la cuenta con rol de administrador, presentando la selección de empresa para soporte. RDS no contiene cuentas cliente activas y `V2_ALLOW_ADMIN_SUPPORT_MODE=false`; no se habilitó soporte ni se seleccionó una empresa para cargar su workspace. Hace falta una cuenta cliente activa para certificar el recorrido de cliente sin cambiar la configuración real.
- `git diff --check` ejecutado.

## Revisión de paginación

- La vista usa 50 registros por página, igual que Usuarios; el endpoint mantiene su límite máximo validado y el mismo tamaño predeterminado.
- Los filtros y el orden vuelven a la primera página; los controles de consulta y paginación quedan bloqueados durante la carga.
- Al cambiar de página, filtro u orden se limpia la tabla anterior y se cierra el detalle para no asociarlo a una consulta distinta.
- Las respuestas tardías de lista y detalle se ignoran; un rango de fechas inválido invalida la consulta pendiente y presenta el error en lugar de aceptar datos obsoletos.
- Se añadieron pruebas para los límites Anterior/Siguiente, cambio de página, reinicio de página al filtrar/ordenar, invalidación de fecha y cierre de detalles ante respuestas tardías.

## Para retomar

La consola de administración se probó de extremo a extremo contra la API local y RDS. Para completar el recorrido del portal cliente, configurar/proporcionar una cuenta cliente de prueba autorizada; no existe actualmente una cuenta cliente activa y el modo de soporte administrativo está apagado.

Al inicio ya había cambios de trabajo ajenos a esta tarea (incluidos recuperación de contraseña y el manual DOCX); se conservaron sin revertirlos.
