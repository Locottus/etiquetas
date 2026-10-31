# Pendientes y continuidad V2

Ultima verificacion: 31/10/2026, aproximadamente 17:40 UTC.
Leer este documento al retomar. El estado descrito es el ultimo observado;
comprobarlo de nuevo antes de actuar. No contiene credenciales.

## 1. Estado Actual

| Elemento | Ultimo estado verificado |
| --- | --- |
| AWS RDS | PostgreSQL 18.3, base postgres, esquema esl_v2 |
| Migraciones | 011 a 014 aplicadas; **015 pendiente** |
| Reintento de 015 | Bloqueado antes de aplicar cambios por otra sesion V2 |
| Instancia externa | Sesion fast-price-v2 desde 52.2.76.232; verificar de nuevo su origen |
| Acceso AWS disponible | Perfil predeterminado falla con InvalidClientTokenId |
| SSH local | Solo known_hosts; sin clave/configuracion disponible en el perfil consultado |
| API local esl-v2-backend | **Detenida**; no se restauro en el ultimo intento |
| Angular y APIs de revision | **Detenidos** en 4204-4207, 5004 y 5006 |
| PostgreSQL local del proyecto | fast-price-v2-db y esl-v2-multiprovider-test **detenidos**, sin borrar volumenes |
| Puertos locales comprobados | Cero listeners en 4204-4207, 5002, 5004, 5006, 5433 y 55434 |
| Codigo y builds | Implementados y probados; imagen nueva preparada, no desplegada contra RDS |
| Git | Commit final de la revision f107886 subido a origin/main; este documento se crea despues |
| Email | Desactivado, sin integracion con eventos ni frontends |

La instruccion mas reciente del usuario fue detener todo ESL V2 local y
reintentar la migracion. No volver a afirmar que los portales estan activos
basandose en notas anteriores. Los contenedores v2-backend y v2-frontend que
permanecieron activos pertenecen a otro repositorio (proyecto-fullstack), no a
etiquetas. Tampoco se detuvieron los servicios mapa360. No tocarlos por similitud
de nombre.

## 2. P0: Desbloquear La Migracion RDS

- [ ] Recuperar acceso AWS/SSH autorizado para el servidor de ESL V2, o pedir
  al operador que detenga alli todas las instancias API/workers V2.
- [ ] Verificar cuenta, region, servidor y proyecto antes de detener servicios.
  No usar perfiles AWS de otros proyectos ni asumir que la IP sigue identificando
  la misma instancia.
- [ ] Detener tambien supervisores/reinicios automaticos de esa aplicacion durante
  la ventana. Cerrar una conexion PostgreSQL no equivale a detener el servicio.
- [ ] Confirmar en RDS que no quedan sesiones fast-price-v2, aparte de la propia
  conexion de mantenimiento.
- [ ] Crear un respaldo nuevo inmediatamente antes de migrar; los respaldos
  anteriores no sustituyen uno actualizado si hubo actividad remota.
- [ ] Aplicar 015 sin modificar ni saltarse las protecciones del migrador.

**No usar pg_terminate_backend para ganar una carrera contra un servicio que se
reconecta. No quitar la comprobacion de sesiones del migrador. No arrancar el
backend nuevo contra el esquema 014.** Si el acceso vuelve a fallar, detenerse
y pedir que se restablezca en el terminal o por el operador; nunca solicitar
claves, tokens o contrasenas a traves del chat.

### Respaldo Existente

Ultimo respaldo con TLS verificado:

```text
%TEMP%/esl-v2-backups/esl_v2-2026-10-31T17-40-22-872Z.dump
Bytes: 1375186
SHA256: e52ee0f7342ad15ec8749b2808d96bd8f08cbdc0dd788dfdefab328e15d783b9
```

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

- [ ] Confirmar EMAIL_ENABLED/V2_EMAIL_ENABLED desactivado; no activar SendGrid ni
  vincular email con eventos durante este despliegue.
- [ ] Arrancar la imagen coincidente solo despues de aplicar 015.
- [ ] Desplegar de forma coordinada las otras instancias V2; no dejarlas ejecutando
  versiones incompatibles ni reabrir trafico antes de las comprobaciones.
- [ ] Readiness HTTP 200 y auditoria de esquema lista, con TLS verificado.
- [ ] Comparar conteos de negocio antes/despues; no borrar datos ni colas para
  corregir una validacion fallida.
- [ ] Validar acceso administrador y cliente, aislamiento de empresa, preview y
  confirmacion de importacion, pagina/busqueda y consola operativa en el entorno
  desplegado con datos de prueba autorizados.
- [ ] Comprobar workers/heartbeats y colas. No confundir aceptacion del fabricante
  con actualizacion fisica de pantalla.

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

- [ ] Provisionar o configurar Prometheus externo con las reglas entregadas.
- [ ] Configurar acceso seguro a /api/v2/metrics mediante archivo privado de token.
- [ ] Configurar Alertmanager y receptor autorizado: aun no existe un receptor
  externo provisionado. Esto no implica habilitar email de negocio.
- [ ] Probar ausencia/error de worker, cola vencida y resultado desconocido en
  un entorno aislado; documentar respuesta y responsables.
- [ ] Separar incidentes actuales de fallos historicos y definir reconocimiento
  y cierre de alertas antes de prometerlo en la interfaz.

## 5. P1: Experiencia De Frontend Pendiente

- [ ] Ampliar E2E a desconexion, sesion expirada, concurrencia, errores de red y
  resultados parciales. Los recorridos normales ya se probaron; no rehacerlos
  como si toda la revision estuviera pendiente.
- [ ] Auditar accesibilidad con teclado/lector de pantalla y dispositivos reales;
  probar camara y lector handheld. Solo se verifico captura escrita y movil emulado.
- [ ] Unificar idiomas del wizard y Operaciones; traducir estados/codigos con
  acciones claras sin ocultar el diagnostico tecnico.
- [ ] Mostrar selecciones fijadas fuera de pagina y permitir quitarlas una a una.
- [ ] Desambiguar codigos coincidentes con un selector que permita identificar
  todas las opciones pertinentes, tambien fuera de pagina.
- [ ] Persistir filtros/navegacion por usuario y mejorar conteos filtrados y estados
  de carga/vacio/error. La conservacion tras guardar ya esta implementada.
- [ ] Exportar errores de filas, ampliar historial y explicar claramente las
  cancelaciones parciales antes de confirmarlas.
- [ ] Distinguir progreso de importacion, publicacion y refresco de pantalla.
- [ ] Ofrecer detalle y acciones seguras en alertas, con reconocimiento persistente.
- [ ] Evaluar cursores/instantaneas para catalogos que cambian durante la paginacion.
- [ ] Revisar el menu Empresas informativo: el alta funcional esta actualmente
  en Conexiones de proveedor; evitar presentar el menu como un CRUD terminado.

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

Leer este documento y verificar el estado real de servicios y sesiones. Resolver
el acceso/parada de la instancia externa antes de volver a intentar 015. No
continuar con desarrollo de UX para ocultar el bloqueo de despliegue. Al cerrar
la siguiente intervencion, actualizar los checkboxes, resultados y fecha de este
documento, sin secretos, y distinguir siempre implementado, probado y desplegado.