# Asignaciones y carga multiproveedor V2

## Asignacion operativa

Administrator permite seleccionar un recurso del catalogo de la conexion/tienda y asignarlo a un lote de 1 a 20 etiquetas vinculadas. El navegador envia UUID de recurso y etiquetas, tipo e idempotencia; no elige credenciales ni la ruta de envio.

El backend deriva la conexion y la tienda externa de cada etiqueta. Rechaza recursos de otra conexion, tienda o empresa, conexiones inactivas, recursos deshabilitados y capacidades no soportadas. Una operacion pendiente reserva la etiqueta y bloquea unbind y asignaciones concurrentes. Cada etiqueta tiene su propio resultado; los rechazos parciales no revierten etiquetas aceptadas.

Las asignaciones se conservan en `esl_label_resource_operations` y en el historial normal de operaciones. El worker revalida el contexto antes de enviar. Tras aceptar el comando, guarda esa fase y solicita el refresco. Un fallo del refresco solo reintenta el refresco, no vuelve a ejecutar el comando. Timeouts ambiguos dejan `unknown` y conservan la reserva.

**Consultar proveedor** compara el estado observado con la identidad de la asignacion pendiente. Si coincide, agenda el refresco sin repetir la asignacion. Si falta evidencia, el estado sigue siendo desconocido; no hay liberacion forzada ni reenvio ciego.

### Alcance ZKONG verificado con contrato

- Access point: `bindItemPriceTag/1` con el producto ya vinculado y el `apMac` del AP de esa misma cuenta/tienda. El AP debe existir y estar en linea. Esto no registra hardware nuevo ni mueve APs entre tiendas.
- Plantilla: `bindMulti` con template ID, etiqueta y producto vigente. Se habilita para `sceneNumber=4`, el contrato documentado en el manual disponible.
- Otras escenas se muestran en el catalogo, pero no se ofrecen como asignables mientras no exista un comando verificado. No se modifica un producto compartido para simular una plantilla por etiqueta.
- Antes de enviar una asignacion ZKONG se consulta la vinculacion remota. Debe contener exactamente el producto canonico esperado. Se rechazan vinculaciones multiproducto o divergentes en vez de eliminar sus otros productos.
- Estado aceptado y refresco solicitado significan confirmacion de API, no prueba optica de pantalla ni garantia radio. Falta certificar cada operacion en un piloto de hardware autorizado.

Otros fabricantes implementan `assignTemplate`, `assignAccessPoint` y opcionalmente `getLabelResourceState` dentro de su adaptador. Las capacidades efectivas siguen siendo la interseccion de adaptador, catalogo y restricciones de conexion.

### Rutas administrativas

Todas requieren JWT `platform_admin`, bajo `/api/v2/admin/companies/:companyId/label-resource-assignments`:

| Metodo | Ruta | Uso |
| --- | --- | --- |
| GET | `/targets?connectionId=...&storeId=...&search=...` | Buscar hasta 50 etiquetas vinculadas |
| POST | `/` | `{kind,resourceId,labelIds,idempotencyKey}`; HTTP 202 y resultados por etiqueta |
| GET | `/?ids=...` | Consultar hasta 20 operaciones especificas |
| GET | `/?connectionId=...&storeId=...` | Recuperar las ultimas 50 operaciones del contexto |
| POST | `/:id/reconcile` | Confirmar estado externo sin repetir el comando |

La migracion 014 crea reservas e indices, protege rutas por trigger y habilita las capacidades de asignacion del proveedor ZKONG. Debe desplegarse junto con el backend compatible.

## Pruebas de carga ejecutadas

Se utilizo PostgreSQL desechable local, dos drivers de contrato en memoria, dos empresas, ocho tiendas y 16 conexiones. Ninguna prueba contacto RDS ni fabricantes fisicos. Los codigos se repiten entre empresas/proveedores deliberadamente; cada llamada verifica empresa, driver, cuenta, tienda y la identidad opaca original de sus etiquetas.

| Metrica | Perfil 10K | Perfil 50K |
| --- | ---: | ---: |
| Productos totales | 10.000 | 50.000 |
| Etiquetas/destinos | 20.000 | 100.000 |
| Workers de prueba | 8 | 8 |
| Rechazos inyectados y recuperados | 400 | 2.000 |
| Destinos finalmente sincronizados | 20.000 | 100.000 |
| Errores inesperados | 0 | 0 |
| Procesamiento local aproximado | 288 trabajos/s | 390 trabajos/s |
| Latencia de trabajo p95 | 35,98 ms | 25,61 ms |
| HTTP estado p95, 8 clientes concurrentes | 66,02 ms | 49,61 ms |
| Filas importadas en una solicitud | 1.250 | 5.000 |
| Duracion de importacion | 3,40 s | 13,71 s |
| Workspace completo de una empresa | 6,37 MB | 31,92 MB |
| Tiempo workspace completo | 230 ms | 935 ms |
| RSS maximo del proceso de prueba | 261 MiB | 429 MiB |

Los datos originales estan en `LOAD_MULTIPROVIDER_10K_2026-10-31.json` y `LOAD_MULTIPROVIDER_50K_2026-10-31.json`. El perfil 50K incluye seleccion indexada de trabajos pendientes y recuperacion de leases separada; no es una comparacion controlada de rendimiento contra el perfil anterior.

**No son resultados de latencia de fabricantes ni un SLA de produccion.** Los drivers de carga responden en memoria; los tiempos incluyen el PostgreSQL y el equipo Docker local, ademas de procesos de desarrollo compartidos. El worker de produccion actual procesa trabajos de forma secuencial; el arnes multiplica workers para probar concurrencia entre instancias, no afirma que exista esa paralelizacion automatica en un unico servidor.

### Hallazgo de escala

El enrutamiento y la cola completan el escenario 50K, pero el endpoint workspace sigue descargando el catalogo completo. Una respuesta de 31,92 MB por empresa exige paginacion/consulta incremental antes de certificar una experiencia de cliente masiva, especialmente en moviles. La prueba mide su coste y deja la limitacion explicita; no debe interpretarse como certificacion del navegador con ese volumen.

La importacion neutral de 5.000 filas se realiza transaccionalmente y agenda todos los destinos de la sucursal. Su tiempo local de 13,71 s debe considerarse para limites de proxy y UX de cargas grandes. Dividir archivos o incorporar trabajos de importacion asincronos es el siguiente escalon para volumen sostenido.

### Reproducir

Configurar solo una base desechable en loopback. El script rechaza destinos RDS/remotos y crea/elimina su propio esquema `load_*`.

```powershell
$env:V2_LOAD_DATABASE_URL = 'postgresql://postgres:<clave-local>@127.0.0.1:55434/postgres'
node.exe V2/apps/backend-v2/scripts/load-multiprovider.js --products=5000 --companies=2 --stores=4 --workers=8 --import-rows=1250 --requests=100
node.exe V2/apps/backend-v2/scripts/load-multiprovider.js --products=25000 --companies=2 --stores=4 --workers=8 --import-rows=5000 --requests=200
```

Opciones de gate: `--max-job-p95-ms=...`, `--max-http-p95-ms=...`. `--report=...` guarda metricas JSON. `--products` indica productos por empresa, no total.

## Seguridad y despliegue

No se ejecutaron comandos fisicos de asignacion en esta tarea. Las pruebas de adaptador verifican endpoint/payload; la integracion comprueba reservas, scopes, fallos parciales, refrescos y reconciliacion con dobles. ZKONG sigue siendo el unico fabricante real instalado. Correo permanece deshabilitado y no tiene integracion con estas asignaciones.

La migracion 014 fue aplicada en RDS `postgres/esl_v2` con la API V2 detenida y respaldo privado previo: `esl_v2-2026-10-31T16-06-16-619Z.dump`, SHA-256 `cad722618c1dd04313046f4153bfd64f963daef0768fea010d9d43f75366d6fe`. El respaldo y la instantanea de filesystem de la API previa permanecen fuera del repositorio en el directorio temporal privado de respaldos.

La imagen compatible fue construida y desplegada como `esl-v2-backend` en el puerto 5002. Readiness HTTP 200 y tablas de asignacion presentes. Auditoria posterior: dos empresas, dos sucursales, dos conexiones, ocho etiquetas y ocho reservas, sin cambios de conteo; cero asignaciones reales y email deshabilitado. Los datos masivos se crearon y eliminaron exclusivamente en esquemas temporales de PostgreSQL local.

Validacion funcional de cierre: backend 156 pruebas aprobadas, incluida integracion PostgreSQL; Administrator 80 pruebas aprobadas. Los tests nuevos cubren ademas refresco sin repetir comandos, productos remotos incompatibles, recursos ajenos, reintentos de transporte de frontend y permisos del API.