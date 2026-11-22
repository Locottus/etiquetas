# Pendientes y continuidad V2

Ultima verificacion: 31/10/2026, aproximadamente 23:30 UTC.
Leer este documento al retomar. El estado descrito es el ultimo observado;
comprobarlo de nuevo antes de actuar. No contiene credenciales.

## Actualización 09/11/2026 (precios/promociones)

- Migración `017_pricing_promotions_domain.sql` aplicada en RDS (`esl_v2`).
- Migraciones `018_price_processing_leases.sql` y
  `019_pricing_idempotency.sql` aplicadas en RDS el 21/11/2026.
- Respaldos TLS previos:
  - `esl_v2-2026-11-21T23-24-49-420Z.dump`, SHA256
    `ffb8f1cc3216a465e64b5e11492d59868438609ac7f5403f41edfcdd7f553a91`
  - `esl_v2-2026-11-21T23-42-36-424Z.dump`, SHA256
    `2a69c64e3f08d870878e43df803e46a27ea249531f319e69c72546eeb9b35525`
- `npm run db:audit`: controles 018 y 019 en `true`, sin sesiones API durante la
  migración.
- Respaldo previo verificado TLS:
  - `C:\Users\herli\AppData\Local\Temp\esl-v2-backups\esl_v2-2026-11-09T17-15-57-977Z.dump`
  - SHA256 `44caf9e06aaf55c087513f2d954b18cbe4b215884ccea6d838e1739b288efaa7`
- `npm run db:audit` posterior a la migración: controles de esquema en `true`, incluyendo
  `productPrices`, `priceHistory`, `scheduledPriceChanges`, `promotions` y
  `pricePublicationEvents`.
- Riesgo de continuidad de cambios programados mitigado en código:
  - worker `priceScheduler` en backend (`V2_PRICE_SCHEDULER_INTERVAL_MS`, default 5000 ms)
  - heartbeat en observabilidad para el worker
  - endpoints de operación para list/retry de programaciones fallidas
  - cancelación de programaciones, leases multiinstancia y claves de idempotencia
    persistentes
  - publicación ESL conectada a la cola real y confirmación física separada

## 1. Estado Actual

| Elemento | Ultimo estado verificado |
| --- | --- |
| AWS RDS | PostgreSQL 18.3, base postgres, esquema esl_v2 |
| Migraciones | **011 a 016 aplicadas** en RDS (016 el 31/10 ~23:13 UTC, tras reiniciar RDS sin sesiones API; respaldo `esl_v2-2026-10-31T23-12-02-648Z.dump`, SHA256 1abd63a2902276d82df243d57f4aab2f35d15dfa55be922ed222807aba229a64). Esquema 10/10 controles OK; conteos sin cambios (3 empresas, 3 tiendas, 2 conexiones, 17260 productos, 8 etiquetas, 25 vinculos, 4 usuarios) |
| Codigo local nuevo (sin desplegar) | Desactivacion auditada, mejoras UX/resiliencia en ambos portales, daemon en bandeja, SQL delta SAP probado. Ver seccion 10 |
| Instancia externa | 52.2.76.232 (`api.fast-price.com`) actualizada por el usuario; ready 200 con codigo 015 (~21:53 UTC) |
| Acceso AWS disponible | Perfil predeterminado falla con InvalidClientTokenId |
| SSH local | Solo known_hosts; sin clave/configuracion disponible en el perfil consultado |
| API local esl-v2-backend | **Detenida** por instruccion del usuario (~22:00 UTC); produccion solo en la instancia publica |
| Angular y APIs de revision | Locales **detenidos** en 4204-4207, 5004 y 5006 |
| Frontends publicos | www (customer) y admin.fast-price.com actualizados; bundles identicos a los builds locales (main-4VI4KTHE / main-I5GIJGK3) |
| PostgreSQL local del proyecto | fast-price-v2-db y esl-v2-multiprovider-test **detenidos**, sin borrar volumenes |
| Codigo y builds | Desplegado en la instancia publica y en el API local; ambos contra RDS |
| Git | Commit final de la revision f107886 subido a origin/main; este documento se crea despues |
| Email | Desactivado, sin integracion con eventos ni frontends |

La instruccion mas reciente del usuario fue detener todo ESL V2 local y
reintentar la migracion. No volver a afirmar que los portales estan activos
basandose en notas anteriores. Los contenedores v2-backend y v2-frontend que
permanecieron activos pertenecen a otro repositorio (proyecto-fullstack), no a
etiquetas. Tampoco se detuvieron los servicios mapa360. No tocarlos por similitud
de nombre.

## 2. P0: Desbloquear La Migracion RDS

**Resuelto el 31/10/2026 ~21:40 UTC.** Tras reiniciar RDS no quedaba ninguna
sesion fast-price-v2 (incluida 52.2.76.232). 015 es aditiva (dos tablas e
indices) y el chequeo de esquema solo exige existencia de objetos, por lo que una
reconexion de la instancia antigua no se rompe por el esquema.

- [x] Confirmar en RDS que no quedan sesiones fast-price-v2 (verificado con
  pg_stat_activity, solo conexion de mantenimiento).
- [x] Respaldo nuevo inmediatamente antes de migrar (ver abajo); pg_restore
  --list legible, 21 entradas de datos.
- [x] Aplicar 015 con el migrador y sus protecciones intactas; estado posterior
  read-only: 015 applied.
- [ ] Acceso AWS/SSH autorizado a 52.2.76.232 sigue sin estar disponible; necesario
  para el punto 3 (instancia publica).

**No usar pg_terminate_backend para ganar una carrera contra un servicio que se
reconecta. No quitar la comprobacion de sesiones del migrador. No arrancar el
backend nuevo contra el esquema 014.** Si el acceso vuelve a fallar, detenerse
y pedir que se restablezca en el terminal o por el operador; nunca solicitar
claves, tokens o contrasenas a traves del chat.

### Respaldo Existente

Respaldo pre-015 con TLS verificado (pg_dump 18, esquema esl_v2):

```text
%TEMP%/esl-v2-backups/esl_v2-2026-10-31T21-39-38-068Z.dump
Bytes: 1375186
SHA256: bc55785850d66eac85835c3dbeec2aef99444dc13cfca3332bd83d5a379442b0
```

El host no tiene `pg` instalado: el respaldo se hizo con el mismo comando
pg_dump que usa backup-schema.js, credenciales solo en el entorno del proceso.

Tambien hay un export previo del runtime en
`%TEMP%/esl-v2-backups/backend-pre015.tar`. Estos archivos pueden desaparecer al
limpiar temporales: verificar existencia e integridad y trasladarlos a un destino
duradero autorizado. Contienen datos operativos; no subirlos a Git. No asumir
que el export por si solo restaura secretos, configuracion o compatibilidad de DB.

### Comandos De Referencia

Desde la raiz del repositorio, PowerShell. Ejecutarlos solo tras resolver el
acceso externo y coordinar la ventana; no son una confirmacion de despliegue.

```powershell
# Estado de migraciones, sin aplicar cambios.
docker compose --env-file V2/.env -f V2/docker-compose.rds.yml run --rm --no-deps backend npm run db:migrate

# Construir el backend coincidente sin arrancarlo.
docker compose --env-file V2/.env -f V2/docker-compose.rds.yml build backend

# Detener el API local; detener por separado las instancias remotas verificadas.
docker compose --env-file V2/.env -f V2/docker-compose.rds.yml stop backend
```

Crear el respaldo desde el host usando
[backup-schema.js](../apps/backend-v2/scripts/backup-schema.js), configurando
explicitamente RDS, esquema esl_v2 y TLS verify-full. No ejecutarlo dentro de una
imagen sin Docker CLI. El script usa pg_dump de PostgreSQL 18, guarda fuera del
repositorio y genera un manifiesto con checksum. Mantener los secretos en el
entorno, sin imprimirlos ni escribirlos en comandos literales.

Despues de comprobar respaldo y ausencia de otras instancias:

```powershell
docker compose --env-file V2/.env -f V2/docker-compose.rds.yml run --rm --no-deps backend npm run db:migrate -- --apply
```

El historial debe indicar 015 aplicada con checksum coincidente. Si el comando
vuelve a detectar sesiones, no continuar al arranque ni forzar la migracion.

## 3. P0: Desplegar Y Comprobar El Backend Nuevo

- [x] EMAIL_ENABLED no definido en V2/.env (default false); /admin/mail/health
  responde enabled:false, configured:false.
- [x] Imagen reconstruida con el codigo actual y arrancada tras 015 (esl-v2-backend,
  127.0.0.1:5002), healthy en 5 s.
- [x] Readiness 200; db:audit con TLS: los 9 controles de esquema en true, 0 codigos
  canonicos duplicados.
- [x] Conteos identicos antes/despues: 2 empresas, 2 tiendas, 2 conexiones,
  17257 productos, 8 etiquetas, 25 bindings, 3 usuarios, outbox 4, sync jobs 0.
- [x] Login administrador 200; /admin/observability 200 (status ok, sin alertas,
  todas las colas en 0); sin token 401. Sesiones API solo desde el host local.
- [x] Heartbeats: imports, productSync, reconciliation y resources activos;
  bindings y email deshabilitados por configuracion; sin last_error_code.
- [x] **Instancia publica** actualizada por el usuario: `https://api.fast-price.com/api/v2/ready`
  200; login admin 200; /admin/observability 200 (ok, 0 alertas, colas en 0);
  mail enabled:false; companies 2; sin token 401. Workers con 2 instancias sanas
  (publica + local), conteos sin cambios. /api/v2/metrics 404 porque
  V2_METRICS_TOKEN no esta configurado (ver P1).
- [x] Frontends publicos: www y admin 200, rutas SPA profundas 200, proxy
  same-origin /api/v2/ready 200 en ambos hosts; login admin y /admin/observability,
  /admin/companies, /admin/operations 200 via admin.fast-price.com; sin token 401.
- [x] CORS: **decision del usuario** mantener CORS abierto; la seguridad es
  autenticacion + JWT. Verificado en produccion: sin token, token basura, alg=none,
  HS256 con secreto ajeno y token de cliente con rol alterado -> 401; cliente en
  ruta admin o con companyId ajeno -> 403; cambio de contrasena revoca el token
  anterior (401). JWT HS256 fijado, iss/aud/exp, revalidacion en BD por peticion.
  Brechas conocidas: login limitado 10/15 min por IP en memoria por instancia y
  sin bloqueo por cuenta.
- [x] API local detenida (esl-v2-backend Exited); restart unless-stopped no la
  reinicia.
- [x] Portal cliente verificado en produccion via www.fast-price.com/api/v2 con
  empresa QA aislada `QA-SMOKE-202610312205` (sin conexiones de proveedor, sync=false):
  import preview/commit (3 validas, 1 error), job async completado, login cliente,
  paginacion 2+1, busqueda, lookup exacto sin mayusculas, cambio de precio 202
  persistido (not_configured), precio invalido 400, busqueda amplia sin filas de
  otras empresas. Empresa QA dejada `inactive` y su usuario `active=false` (no hay
  endpoints de baja); 3 productos QA permanecen en esa empresa inactiva.
  Datos reales intactos: V1-ZKONG-LIVE 400 + V1-DAMAS 16857 productos.
- [x] Validacion funcional cliente/admin en el entorno publicado (ver arriba).
  Pendiente solo prueba visual en navegador real y hardware.

```powershell
docker compose --env-file V2/.env -f V2/docker-compose.rds.yml up -d --no-deps backend
docker compose --env-file V2/.env -f V2/docker-compose.rds.yml exec backend npm run db:audit
```

Comprobar tambien `http://127.0.0.1:5002/api/v2/ready` y el endpoint HTTPS de V2
del entorno publicado. **db:audit puede mostrar ready:false sin salir con error**:
revisar su contenido, no solo el exit code. La ruta administrativa protegida es
`/api/v2/admin/observability`; metricas en `/api/v2/metrics`, con bearer token.

Si falla el despliegue, conservar evidencias y coordinar la recuperacion con el
respaldo y la version de esquema correspondiente. No hacer rollback de datos
ni levantar una imagen antigua a ciegas.

## 4. P1: Observabilidad Operativa

- [x] Prometheus v2.55.1 y Alertmanager v0.27.0 instalados en el servidor API
  (31/10 ~23:27 UTC) con `infrastructure/observability/install-monitoring.sh`;
  Docker es snap, configuracion en `/var/snap/docker/common/esl-v2-monitoring`,
  solo 127.0.0.1:9090/9093, limites 256m/64m, 5 reglas cargadas.
- [x] `V2_METRICS_TOKEN` generado y escrito en `V2/.env` del servidor (respaldo
  `.env.bak.20261031232545`, ignorado por git); toma efecto al levantar el backend.
- [ ] Receptor de Alertmanager: el usuario decidio no configurarlo por ahora.
  Reejecutar el instalador con ALERT_EMAIL_TO/SMTP_* o SLACK_CHANNEL.
- [ ] Tras `./start.sh`, confirmar objetivo `esl-v2` UP (`--status`).
- [ ] Configurar Alertmanager y receptor autorizado: aun no existe un receptor
  externo provisionado. Esto no implica habilitar email de negocio.
- [ ] Probar ausencia/error de worker, cola vencida y resultado desconocido en
  un entorno aislado; documentar respuesta y responsables.
- [ ] Separar incidentes actuales de fallos historicos y definir reconocimiento
  y cierre de alertas antes de prometerlo en la interfaz.

## 5. P1: Experiencia De Frontend Pendiente

Implementado y probado localmente el 31/10 (sin desplegar; ver seccion 10):

- [x] Resiliencia: motivo de cierre de sesion (expirada/revocada) visible en el
  login, expiracion proactiva en reposo, errores de red/servidor/429 localizados,
  aviso de precio cambiado por otro usuario, resultados parciales por etiqueta.
  Pruebas en `src/app/resilience.spec.ts` de ambos portales (unitarias con HTTP
  simulado; no sustituyen un E2E en navegador real).
- [ ] Auditar accesibilidad con teclado/lector de pantalla y dispositivos reales;
  probar camara y lector handheld. Solo se verifico captura escrita y movil emulado.
- [x] Idiomas: importacion Excel, Operaciones y wizard completos en en/es/fr/pt
  (fr/pt carecian de 50 claves); estados, alertas y codigos traducidos con el
  codigo tecnico visible como tooltip/detalle (`locale.code()`).
- [x] Selecciones fuera de pagina visibles como chips y removibles una a una.
- [x] Codigos ambiguos: selector de candidatos (local y remoto) con proveedor,
  conexion, tienda y estado; productos incluyen `storeName`.
- [x] Filtros/navegacion persistidos por usuario (cliente y Operaciones) en
  localStorage, nunca tokens; estados de carga en listas vacias.
- [x] Importacion: exportar errores a CSV (con proteccion contra formulas),
  historial con fecha/modo/progreso, confirmacion de cancelacion explicando filas
  ya guardadas. Historial sigue limitado a 20 por tienda.
- [x] Tres etapas tras importar: filas guardadas / enviado a proveedores (cola de
  la tienda en vivo) / refresco solicitado (sin prometer redibujado fisico).
- [x] Alertas con texto de ayuda, accion segura (filtrar historial o abrir
  conexiones) y reconocimiento por administrador que expira al resolverse.
  Reconocimiento local (navegador), no compartido entre administradores.
- [ ] Evaluar cursores/instantaneas para catalogos que cambian durante la paginacion.
- [x] Menu Empresas funcional: empresas, sucursales y productos con
  desactivar/reactivar, motivo obligatorio e historial (ver seccion 10).

## 6. P1: Validacion Fisica Y Fabricantes

- [ ] Piloto ZKONG autorizado: precio, bind/unbind, asignacion de plantilla/AP,
  refresco y comprobacion visual de la pantalla en la tienda.
- [ ] Verificar escena 4 y producto unico para asignaciones de plantilla soportadas;
  no prometer multiproducto, otras escenas ni LCD/video sin implementacion validada.
- [ ] Validar media y conectividad AP con inventario/credenciales reales autorizados.
- [ ] Incorporar otro fabricante solo con su API, adaptador real y hardware/cuenta
  disponibles. Los dos dobles usados en carga no lo certifican.
- [ ] Medir SLA real: los resultados locales no representan latencia o capacidad
  de los servicios del fabricante ni confirmacion de pantalla fisica.

## 7. Lo Ya Completado

- Customer paginado: 50 filas por lista por defecto, busqueda global, lookup por
  codigo y selecciones conservadas entre paginas; precio y recargas coherentes.
- Importaciones de productos asincronas con archivo cifrado, parsing fuera del
  hilo principal, checkpoints de 250 filas, progreso, historial y cancel/retry.
  Los endpoints anteriores y la importacion de etiquetas conservan su contrato.
- Consola de colas/workers, heartbeats y cinco reglas Prometheus validadas.
- Corregido desbordamiento de tablas operativas en movil: scroll interno y nombres
  legibles. Verificado en viewport 390 x 844 sin overflow de pagina.
- Pruebas desde ambos portales reales y PostgreSQL desechable: acceso, empresa,
  sucursal, usuario, cambio de contrasena, aislamiento, precio, pagina/busqueda,
  captura escrita fuera de pagina, bind/unbind e importacion con una fila invalida.
- Regresion: 167 backend/SDK/contratos + 82 Administrator + 35 Customer = 284
  aprobadas sin omisiones. Ambos builds de produccion completados sin advertencias.
- Ambos manuales Word actualizados a 1.2 y reabiertos para verificar contenido.
- Commit f107886 publicado; auditoria de los cambios entregados sin coincidencias
  con credenciales configuradas ni firmas de claves. No equivale a auditoria
  exhaustiva de seguridad de todo el historial.

No volver a ejecutar cargas en RDS para repetir esta evidencia. Si hace falta
regresion, arrancar solo PostgreSQL desechable y configurar explicitamente
V2_TEST_DATABASE_URL; el contenedor esta ahora detenido.

## 8. Referencias Para Retomar

- [Revision frontend y resultados](REVISION_FRONTEND_2026-10-31.md).
- [Contratos, limites y runbook operativo](ESCALABILIDAD_Y_OBSERVABILIDAD.md).
- [Asignaciones y pruebas de carga](ASIGNACIONES_Y_CARGA_V2.md).
- [Manual cliente](Manual_Usuario_Clientes_V2.docx).
- [Manual administrador](Manual_Usuario_V2.docx).
- [Scripts de revision y actualizacion de manuales](../scripts/README.md).
- [Migracion pendiente 015](../infrastructure/db/migrations/015_workspace_import_observability.sql).

## 9. Primera Accion De La Proxima Sesion

Leer este documento y verificar el estado real de servicios y sesiones. RDS esta
en 015 y produccion (52.2.76.232 + frontends publicos) corre el codigo de 015.
El codigo local nuevo requiere 016 antes de desplegarse (seccion 10). Al cerrar
la siguiente intervencion, actualizar los checkboxes, resultados y fecha de este
documento, sin secretos, y distinguir siempre implementado, probado y desplegado.

## 10. Cambios Del 31/10 Noche (Implementado Y Probado, No Desplegado)

**Despliegue: 016 ya esta aplicada en RDS (31/10 ~23:13 UTC).** Pendiente: desplegar
el backend nuevo y luego los frontends nuevos en los servidores publicos (apagados
por el usuario para la ventana); comprobar `/ready` 200 y la auditoria de esquema.
La imagen anterior tambien funciona sobre 016 si hiciera falta volver atras.

- **Desactivacion auditada (punto 2):** `PATCH /api/v2/admin/companies/:id/status`,
  `.../stores/:id/status`, `.../products/:id/status`, `/api/v2/admin/users/:id/status`
  con `{active, reason}` (motivo obligatorio al desactivar), listado admin de
  productos e historial `/api/v2/admin/lifecycle/:tipo/:id/history`. Bloquea si hay
  importaciones en curso o vinculos pendientes/activos (409 con conteos), exige
  padres activos para reactivar, impide auto-desactivarse y dejar cero
  administradores, revoca tokens del usuario. La importacion ya no reactiva
  productos desactivados (cuenta `inactive`); el portal cliente oculta productos
  de sucursales inactivas. La empresa QA de prueba puede gestionarse desde aqui.
- **SQL delta SAP (punto 3):** `V2/SAP/test/run-tests.ps1` levanta SQL Server 2022
  desechable, simula tablas SAP, ejecuta `product.sql` legado y luego
  `product_delta.sql`: 13/13 escenarios (migracion de pendientes, compatibilidad
  con snapshot legado sin volcado, precio, promo general, promo duplicada, alta,
  baja, mayusculas, lote sin duplicados, cambio durante envio, reintento de lote
  fallido, proteccion de borrado masivo, sin promo general, idempotencia) y
  reinstalacion idempotente.
- **DamaProductD.V2:** al cerrar (X) queda en la bandeja con el icono de
  Fast Price; menu Abrir / Ejecutar ahora / Salir (Salir confirma si hay
  importacion en curso); `--minimized` para iniciar oculto; errores en segundo
  plano como notificacion, no dialogos bloqueantes; log rotado por dia;
  retencion `retentionDays` (30) de logs y respaldos XLSX; manejo global de
  excepciones. `@RunId` por ciclo para lotes SAP.
- **Verificacion final:** backend 168/168 (incluye PostgreSQL real desechable),
  SDK/contratos 6/6, daemon 7/7, Administrator 92/92, Customer 46/46, ambos
  builds de produccion sin advertencias, imagen Docker construida, `npm audit`
  produccion 0 vulnerabilidades, `git diff --check` limpio. Sin commit.