# Catalogo paginado, importaciones y operacion V2

Estado de despliegue: imagen nueva construida y pruebas locales aprobadas.
RDS permanece en 014: el intento de 015 fue bloqueado por una instancia V2 externa
todavia conectada. No se forzo el cambio. El runtime anterior fue restaurado y
readiness responde 200. Hay respaldo previo de esl_v2 y del filesystem del runtime
en el directorio temporal privado de respaldos. Coordinar todas las instancias
antes de aplicar 015 y publicar estos frontends contra el backend nuevo.

## Customer

`GET /api/v2/customer/workspace` devuelve 50 productos y 50 etiquetas por defecto
(maximo 100 por lista), contadores globales y continuaciones independientes.
Parametros: `pageSize`, `productOffset`, `labelOffset`, `productSearch`,
`labelSearch`, `providerCode`, `connectionId`, `state`, `include=all|products|labels`.
`productCode` y `labelCode` buscan coincidencias exactas fuera de la pagina visible.
El servidor impone la empresa autenticada; solo soporte administrador puede indicar
`companyId`. Las coincidencias ambiguas no se resuelven eligiendo arbitrariamente.

Las selecciones de vinculacion sobreviven al cambio de pagina (maximo 20 etiquetas).
Las recargas tras guardar conservan filtros y paginas. La ordenacion tiene desempate
por UUID, pero OFFSET no garantiza una instantanea durante inserciones concurrentes.

## Importaciones De Productos

El wizard Administrator usa trabajos persistentes; las importaciones de etiquetas
y los endpoints sincronicos anteriores mantienen su contrato. No se cambio el daemon.

- `POST /api/v2/admin/companies/:companyId/imports/products?storeId=...&commit=false&sync=true`:
  cuerpo binario, `Content-Type: application/octet-stream`, `X-File-Name` codificado
  con encodeURIComponent y `Idempotency-Key` estable por intento. Respuesta 202 con
  trabajo y Location; no espera el procesamiento.
- `GET /:id` y `GET /?storeId=...`: progreso e historial reciente, sin archivo cifrado.
- `POST /:id/commit`: confirma un preview terminado, con `{ "sync": true }` y nueva
  clave idempotente; reutiliza el archivo del servidor.
- `POST /:id/cancel` y `POST /:id/retry`: cancelacion y reanudacion explicitas.

Todas las rutas requieren plataforma administradora. El worker vuelve a comprobar
rol, actividad y vigencia del solicitante en cada bloque. Hay un trabajo activo
por empresa/tienda. Archivo maximo 10 MiB, formatos xlsx/xls/csv; por defecto 50.000
filas, configurable con `V2_ASYNC_IMPORT_MAX_ROWS` entre 1.000 y 100.000.
El parser corre en un worker thread con limite de memoria y tiempo.

El archivo se cifra con la clave de secretos y contexto propio del trabajo.
Cada bloque de 250 filas y su checkpoint se confirman juntos. Un reinicio o retry
no reaplica bloques ya confirmados. Cancelar detiene bloques futuros: NO revierte
filas ni publicaciones ya encoladas. Fallos y cancelaciones pueden ser parciales.
`processedRows/totalRows` mide filas validas; el resumen conserva filas invalidas
y hasta 200 errores. Un trabajo completed puede contener errores de filas.
La sincronizacion al fabricante ocurre en su cola independiente, no implica que
la pantalla fisica ya haya cambiado. Los previews expiran tras siete dias; los
archivos de commits completados se eliminan inmediatamente. La rotacion de secretos
incluye archivos pendientes.

## Observabilidad

Administrator > Operaciones consulta cada 15 segundos, con la pestaña visible,
`GET /api/v2/admin/observability` (solo plataforma administradora). Muestra colas,
heartbeats, ultimo exito y alertas. Workers desactivados no generan ausencia.

`GET /api/v2/metrics` requiere `Authorization: Bearer <V2_METRICS_TOKEN>`; sin token
configurado no se publica. No incluir credenciales en URLs. Los indicadores usan
etiquetas acotadas (worker, queue, state), nunca empresa, archivo o destinatario.
Heartbeats cada 20 segundos; ausencia a los 90 segundos por defecto
(`V2_WORKER_STALE_SECONDS`). Cola vencida a los 300 segundos
(`V2_QUEUE_ALERT_SECONDS`). Un heartbeat prueba vida, no progreso: una llamada
bloqueada requiere revisar duracion y cola. Los fallos historicos siguen visibles.

Las reglas estan en `infrastructure/observability/prometheus.rules.yml`. Configurar
un Prometheus externo con job `esl-v2`, metrics_path `/api/v2/metrics`, esquema/host del
backend y `authorization.credentials_file` apuntando a un archivo privado con el
token. Cargar ese archivo como rule_files. Si cambia el umbral de cola, ajustar
tambien la regla (300 segundos). Configurar Alertmanager y su receptor por separado:
se entregan reglas, NO se ha provisionado un servicio externo de notificaciones.
El email de negocio permanece desactivado y no esta conectado a estos eventos.

### Respuesta Operativa

1. `WORKER_MISSING`: verificar contenedor, DB, heartbeat y variables; no reenviar
   operaciones con resultado desconocido.
2. `QUEUE_STALLED` o `WORKER_ERROR`: revisar codigo normalizado, capacidad y vigencia
   de conexion/solicitante. Recuperar el worker antes de pedir otro trabajo.
3. `OUTCOME_UNKNOWN`: consultar/reconciliar estado remoto; nunca retry ciego.
4. `QUEUE_FAILED`: revisar caso individual; reanudar importacion conserva checkpoints.
   No borrar estados para silenciar alertas ni asumir rollback completo.

## Migracion Y Verificacion

Requiere migracion 015 antes de iniciar el backend nuevo. Ejecutar `db:migrate`
en modo lectura, detener todas las instancias API/workers V2, hacer `db:backup`,
aplicar `db:migrate -- --apply` y desplegar imagen coincidente. Verificar readiness,
`db:audit` y consola protegida. No ejecutar cargas sobre RDS ni fabricantes reales.

Reportes locales: `LOAD_PAGINATED_10K_2026-10-31.json` y
`LOAD_ASYNC_PAGINATED_20K_2026-10-31.json`. El segundo usa 20.000 productos,
40.000 etiquetas y 5.000 filas importadas: aceptacion 41,8 ms, procesamiento
14,55 s, workspace 40.885 bytes. Son PostgreSQL desechable y dos dobles en memoria,
no una certificacion de latencia ZKONG ni de pantallas fisicas.

Verificacion automatizada: backend y SDK 165 pruebas, Administrator 82 y Customer
35, todas aprobadas sin omisiones. La regresion PostgreSQL (34 pruebas) se repitio
tras ajustar heartbeats de instancias reemplazadas. Promtool valida las cinco
reglas. Diagnosticos del editor sin errores. La revision posterior de navegador
uso ambos portales reales y PostgreSQL desechable con un adaptador sin trafico
externo; incluyo escritorio y movil 390 x 844. Ver REVISION_FRONTEND_2026-10-31.md.
No certifica camara, handheld fisico, despliegue RDS ni fabricantes reales.

## Pendientes De Experiencia Frontend

1. E2E de recorridos completos y pruebas visuales/accesibilidad en movil, handheld,
   teclado y lector real; incluir desconexion, sesion expirada y resultados parciales.
2. Unificar idiomas y mensajes de error del wizard/operaciones; traducir estados
   tecnicos con acciones recomendadas sin ocultar el codigo de diagnostico.
3. Selecciones fijadas visibles y removibles individualmente fuera de pagina,
   desambiguacion guiada de codigos y persistencia de filtros/navegacion por usuario.
4. Exportar errores de filas, explicar progreso de filas frente a publicacion/pantalla,
   ofrecer historial completo y explicar cancelacion parcial antes de confirmarla.
5. Alertas con detalle, reconocimiento y acciones seguras; separar fallos historicos
   de incidentes actuales. Notificaciones externas requieren operacion adicional.
6. Cursores/instantaneas para catalogos muy cambiantes, conteo filtrado y pulido de
   carga/vacio/error. Validar estos cambios con usuarios antes de ampliar el dashboard.