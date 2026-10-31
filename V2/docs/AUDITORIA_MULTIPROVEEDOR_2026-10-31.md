# Auditoria funcional ECL multiproveedor V2

## Dictamen

El enrutamiento operativo se calcula en el backend desde la empresa autenticada, la conexion persistida de cada etiqueta y su tienda externa. La revision cubrio sincronizacion de productos, vinculacion/desvinculacion, idempotencia, colas, reconciliacion, inventario, configuracion administrativa, portal cliente, importador C# y esquema PostgreSQL.

Se corrigieron defectos adicionales y se actualizo el RDS `postgres/esl_v2` con las migraciones 011, 012 y 013. Esto verifica el motor neutral y el esquema; no certifica fabricantes fisicos que no tengan adaptador real instalado.

## Hallazgos corregidos

| Riesgo | Correccion | Evidencia |
| --- | --- | --- |
| Dos productos canonicos con el mismo identificador remoto podian sobrescribirse antes del error local | Reserva de identidad en PostgreSQL previa a la publicacion y al bind; conflicto definitivo sin efectos externos | Prueba con GTIN duplicado: el segundo producto no llama al adaptador y la etiqueta sigue disponible |
| Una confirmacion tardia podia reescribir una operacion reconciliada | Comprobacion bloqueada de operacion pendiente y reserva vigente antes de finalizar | Recepciones tardias bind/unbind conservan el estado ya reconciliado |
| Reconciliacion de cuentas deshabilitadas podia seguir utilizando sus credenciales | Bloqueo por estado de conexion/proveedor antes de consultar inventario | Prueba que registra cero consultas al fabricante deshabilitado |
| Bind recuperado tras timeout podia quedar sin refresco de pantalla | Reconciliacion confirmada agenda sincronizacion durable en la misma transaccion | Job queued y refresh exclusivamente de la etiqueta original |
| Escrituras directas podian saltarse invariantes de ruta o reemplazar una cuenta propietaria | Triggers PostgreSQL para vinculos, etiquetas, mapeos ocupados e identidad de conexiones | UPDATE directo incompatible devuelve SQLSTATE 23514 |
| Readiness solo validaba conectividad | Verificacion de tablas, clave de mapeo por tienda y guards de ruta | Un esquema sin migracion devuelve DATABASE_SCHEMA_OUTDATED |
| Compose local nuevo no incluia todas las tablas posteriores al baseline | Montaje de migraciones pendientes en inicializacion | Bootstrap y esquema probado en PostgreSQL |

## Verificacion final

| Componente | Pruebas aprobadas |
| --- | ---: |
| Backend, incluida integracion PostgreSQL y correo aislado | 153 |
| Administrator | 78 |
| Customer | 31 |
| SDK y contratos compartidos | 6 |
| Daemon C# | 5 |
| Total | 273 |

Ninguna prueba fallida u omitida en estas ejecuciones. Los tests del backend utilizaron PostgreSQL desechable, no registros de prueba insertados en RDS. Imagen Docker construida correctamente, auditoria npm de produccion con cero vulnerabilidades y editor sin diagnosticos nuevos.

La imagen final desplegada incluye tambien el refresco posterior a reconciliacion. Comprobaciones posteriores: readiness HTTP 200, autenticacion existente HTTP 200 y `/api/v2/admin/mail/health` autenticado HTTP 200 con `enabled:false`, `configured:false`. No se envio ningun correo. El contenedor temporal con la copia restaurada de RDS fue eliminado despues del ensayo.

## Procesos verificados

- Configuracion: catalogo de adaptadores reales instalados, esquemas, secretos cifrados, varias cuentas, sucursales canonicas compartidas, habilitacion explicita y bloqueo de cambios de identidad con inventario.
- Cliente: no selecciona API, credenciales ni destino. No puede imponer empresa o conexion. Las selecciones mixtas conservan resultado por etiqueta y los resultados pendientes no se convierten en exito ficticio.
- Productos: cambios de precio e importacion neutral guardan producto y trabajos en la misma transaccion. Las revisiones evitan perder cambios concurrentes. Cada destino valida cuenta, empresa, sucursal, capacidades y mapeo antes de enviar.
- Identidad: clave de producto por conexion/tienda externa; propiedad de la identidad externa reservada antes de una escritura remota. El adaptador puede calcular identidades con contexto de empresa/conexion/tienda.
- Bind/unbind: reservas antes de efectos externos, idempotencia, historial, identidades originales fijadas y proteccion frente a finalizaciones obsoletas.
- Colas: leases, exclusiones, espera de vinculos pendientes y resultados parciales por destino. Una cuenta fallida no cambia las rutas de otra.
- Reconciliacion: inventarios incompletos no demuestran ausencia, cuentas deshabilitadas no se consultan y confirmaciones concurrentes no se aplican dos veces.
- Catalogos: plantillas, APs y media admiten filtros de conexion para una sucursal compartida.
- Daemon: publica una vez por empresa/sucursal y cuenta destinos durables, no entregas fisicas completadas.
- Correo: modulo backend opcional y aislado, sin integracion con ECL o usuarios. Ver EMAIL_API.md.

## Actualizacion de RDS

1. Auditoria inicial con TLS verificado: PostgreSQL 18.3, dos empresas, dos sucursales, dos conexiones, ocho etiquetas y ocho reservas activas/pendientes; cero grupos de codigos canonicos duplicados.
2. Respaldo custom con cliente PostgreSQL 18 a un directorio temporal privado fuera del repositorio. Hash y manifiesto registrados, sin exponer claves ni contenidos.
3. Restauracion del respaldo en un PostgreSQL 18 aislado y aplicacion de las migraciones sobre esa copia. Los conteos de negocio se conservaron y el esquema quedo listo.
4. Conservacion de la imagen anterior como `fast-price-v2-backend:before-review-20261031`.
5. Detencion unicamente de `esl-v2-backend`, respaldo final y aplicacion transaccional de 011-013 con registro de checksum. No se actualizaron precios ni se emitieron ordenes de prueba a fabricantes.
6. Despliegue de la nueva API local conectada a RDS. Readiness HTTP 200 y auditoria de todas las estructuras requeridas en true.
7. Conteos posteriores: dos empresas, dos sucursales, dos conexiones, ocho etiquetas y ocho reservas. Correo deshabilitado y cola de emails vacia.

Respaldos privados: directorio temporal del usuario `esl-v2-backups`. El respaldo final es `esl_v2-2026-10-31T15-27-50-392Z.dump`; checksum SHA-256 `25aeeee66427046bf214ffe56e9163d1826102cdf23863ec84f477c500589534`. No copiarlo al repositorio: contiene datos operativos y hashes de usuarios. Moverlo al almacenamiento de respaldo autorizado con acceso restringido.

El despliegue actualizado es el contenedor local `esl-v2-backend` en el puerto 5002. No se afirma un despliegue independiente en EC2 ni se modificaron otros proyectos Docker. Una imagen anterior no puede usarse contra el esquema nuevo sin comprobar compatibilidad de las claves ON CONFLICT.

## Limites y siguientes gates

- ZKONG es el unico fabricante real instalado. ZKONG2 y el proveedor generico son simuladores; las pruebas con dos drivers no equivalen a certificar dos marcas fisicas.
- Se requiere un piloto autorizado de extremo a extremo con etiquetas fisicas de cada fabricante, incluyendo precio visible, conectividad/AP, fallo parcial y recuperacion. No se uso hardware ni se hicieron envios a fabricantes en esta auditoria.
- La confirmacion de API y el refresco solicitado no son acuses fisicos de pantalla. No hay garantia optica ni de recepcion radio sin evidencia del fabricante.
- Asignacion de templates/AP, LCD/video y migracion fisica entre redes siguen fuera del alcance implementado. Sus operaciones no deben anunciarse como disponibles solo porque exista un catalogo.
- Las sucursales antiguas duplicadas no se fusionan automaticamente. Revisar la correspondencia comercial antes de reorganizar inventario.
- Los adaptadores nuevos deben declarar publicacion idempotente, identidad estable, esquemas, capacidades, descubrimiento completo y contrato de refresco. Un alta en el catalogo no instala codigo ni certifica una API.
- Rendimiento de grandes catalogos, alertas del despliegue y recuperacion ante fallos reales de fabricantes necesitan pruebas operativas por entorno. Las pruebas actuales validan correccion y concurrencia, no un SLA universal.

## Correo aislado

La implementacion toma la funcionalidad de referencia de Twilio SendGrid sin copiar sus secretos ni su autenticacion opcional. API protegida por JWT de administrador, remitente fijo, idempotencia, cifrado, retencion y manejo conservador de resultados ambiguos. Se mantiene `V2_EMAIL_ENABLED=false` y no se modifico ningun frontend para correo.