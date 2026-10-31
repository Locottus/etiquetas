# Revision integrada de frontends V2

Fecha: 31/10/2026. Entorno: Angular Administrator 4206, Customer 4207, API real
5006 y esquema propio en PostgreSQL desechable 55434. Migraciones hasta 015.
Adaptador inyectado sin trafico externo; NO se usaron respuestas HTTP simuladas
en el navegador para los recorridos registrados aqui. No se modifico RDS.

## Recorridos Comprobados

| Recorrido desde navegador | Resultado observado |
| --- | --- |
| Acceso Administrator | Sesion valida, resumen y servicios disponibles |
| Acceso Customer | Empresa correcta, catalogo y contadores globales |
| Productos: pagina 2 y busqueda global | 75 productos iniciales; producto 075 localizado y regreso a pagina 1 |
| Guardar precio | 2,75 persistido y publicacion procesada por cola de prueba |
| Captura escrita fuera de pagina | G75 y TAG075 resueltos mediante lookup del servidor |
| Vincular y cambiar de pagina | Seleccion conservada; resultado individual correcto para TAG075 |
| Desvincular TAG075 | Asociacion liberada; sin error de API |
| Customer movil 390 x 844 | Navegacion abre/cierra, etiquetas legibles y sin overflow de pagina |
| Importacion CSV: preview | 3 filas, 2 validas, 1 rechazada por nombre ausente; sin commit previo |
| Confirmar importacion | 1 creada, 1 actualizada y 1 rechazada, con progreso e historial persistente |
| Comprobacion cruzada Customer | 76 productos, nuevo producto visible y precio actualizado a 4,25 |
| Operaciones | Colas sin pendientes/fallos y workers listos; bind/unbind visibles en historial |
| Empresa y sucursal | Alta desde Conexiones de proveedor, no desde el menu informativo Empresas |
| Crear cliente | Asociado a la segunda empresa; confirmacion correcta |
| Restablecer contrasena | Confirmacion de cambio y revocacion de sesiones; nuevo acceso correcto |
| Aislamiento visible entre empresas | Segundo cliente ve 0 productos/etiquetas y no ve la empresa original |

## Correccion Encontrada

Las tablas nuevas de salud operativa usaban una clase sin estilo y desbordaban
la pagina movil (439 px de contenido para viewport de 390 px). Se reutilizaron
los contenedores del historial y se establecio ancho minimo interno de 600 px.
Nueva medicion: sin overflow de pagina, tablas desplazables dentro de 342 px,
nombres de colas/workers sin cortes. Se agrego asercion al test existente.

## Manuales

Ambos DOCX se actualizaron a revision 1.2 y se reabrieron para verificar contenido:
Manual_Usuario_Clientes_V2.docx y Manual_Usuario_V2.docx. Se reemplazaron las
instrucciones obsoletas de paginacion, precios, asignaciones, importacion y
operaciones, sin reconstruir el resto del documento. Respaldos fuera del repo.
El script reproducible es scripts/update_user_manuals.py.

## Verificacion Automatizada

- Backend, SDK y contratos compartidos: 167 pruebas aprobadas, sin omisiones.
- Administrator: 82 pruebas aprobadas, incluida la regresion de tablas operativas.
- Customer: 35 pruebas aprobadas. Total de esta regresion: 284 pruebas.
- Ambos Word reabiertos y verificados con version 1.2 y capitulos actualizados.
- Auditoria de los cambios pendientes, incluyendo XML de los Word: sin firmas
  de claves ni coincidencias con las credenciales configuradas; sin respaldos
  o archivos de entorno privados; comprobacion de whitespace correcta.
- Builds de produccion de ambos portales completados sin advertencias: Administrator
  518,59 kB iniciales (110,00 kB estimados transferidos), Customer 386,98 kB
  (87,00 kB estimados transferidos). Los artefactos dist ya seguidos por Git se
  incluyen en la entrega.

## Limites Y Publicacion

- RDS permanece en 014. El despliegue nuevo sigue bloqueado por otra instancia
  V2 conectada. Hay que coordinar parada, respaldo, migracion 015 y nueva imagen;
  el runtime anterior quedo restaurado y listo. Git push NO aplica migraciones.
- Las pruebas no certifican radio, pantalla fisica, lectura con camara/handheld,
  disponibilidad de ZKONG ni otros fabricantes. Solo ZKONG tiene adaptador real.
- AP, plantillas y media requieren cuenta, inventario y capacidades reales. No
  se ejecutaron comandos fisicos para completar esta revision.
- El menu Empresas sigue informativo; la gestion funcional esta en Conexiones
  de proveedor. Quedan mejoras de traduccion, desambiguacion, seleccion fijada,
  exportacion de errores y reconocimiento de alertas.
- Email desactivado y sin vinculacion al frontend/eventos. Prometheus entrega
  reglas, no un receptor externo ya provisionado.

La evidencia corresponde a estos recorridos y al software probado; no garantiza
ausencia absoluta de defectos ni sustituye un piloto con hardware y datos reales.