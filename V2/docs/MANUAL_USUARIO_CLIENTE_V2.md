# Manual de Usuario — Cliente V2

> El asistente de IA está habilitado para las empresas activas autorizadas cuando
> el backend y ambos presupuestos están activos. El 28/11/2026 se probó una
> conversación pública en modo soporte de administrador, no con rol cliente.
> La navegación sugerida y el resaltado descritos abajo están probados localmente,
> pero todavía no desplegados.

### Asistente de IA (experimental)

Para un usuario activo de una empresa habilitada, el botón **Asistente IA** abre
un panel donde se puede crear y seleccionar conversaciones, consultar el saldo
del mes, enviar preguntas y leer la respuesta progresiva. También permite
renombrar o eliminar conversaciones. El saldo mostrado es estimado.
El asistente conoce la sección actual y sus opciones generales, pero no ve una
captura de pantalla ni otros campos de formulario. La sección, búsqueda,
identificadores seleccionados y resultados de herramientas autorizadas pueden
enviarse a DeepSeek junto con la pregunta. Puede sugerir abrir una sección:
pulse **Abrir sección sugerida** y confirme. Cambiar de sección puede descartar
filtros y cambios sin guardar; el asistente no modifica datos mediante esta
función. Las propuestas no se restauran al reabrir el historial.
En Productos, Etiquetas, Vinculaciones y Resumen, algunos controles pueden
proponerse para resaltado. Pulse **Mostrar control**: el panel se minimiza y el
control se resalta durante diez segundos. Use **Volver al chat** para continuar.
No se ejecuta la acción resaltada. Se comparten los identificadores de los
controles visibles aprobados y si están habilitados, no los valores de esos
controles; la búsqueda ya incluida en el contexto se sigue enviando.
El presupuesto corresponde al mes UTC y se renueva al comenzar el siguiente;
las recargas no utilizadas vencen al terminar el mes. La tarifa conservadora
configurada puede sobrestimar el consumo fuera de las horas pico.
El asistente puede consultar el estado agregado de sincronización de productos
de tu empresa. Un envío aceptado por el proveedor no confirma la actualización
física de las etiquetas; para investigar operaciones concretas, contacta a
soporte con su identificador.

Las preguntas y el contexto necesario se envían a DeepSeek; no incluyas
contraseñas ni información que no deba compartirse con el proveedor. El historial
no vence automáticamente. Al eliminar una conversación se borran sus mensajes;
los registros de consumo y auditoría se conservan.

**Cancelar** interrumpe la recepción, pero el proveedor podría haber generado
consumo. Si el resultado queda incierto, contacta a soporte. Al agotarse el
presupuesto de la empresa o el global, no se aceptan nuevas consultas.

## 1) URL oficial

- Portal cliente: https://www.fast-price.com/

## 2) Acceso

1. Ingresar con usuario y contraseña de cliente.
2. Si se usa modo soporte con administrador de plataforma, seleccionar empresa antes de operar.

### Recuperar contraseña

1. En la pantalla de acceso, selecciona **¿Olvidaste tu contraseña?** e ingresa
   tu correo de trabajo.
2. Selecciona **Enviar enlace**. Por seguridad, la respuesta no confirma si
   existe una cuenta; si está activa, revisa tu bandeja de entrada y spam.
3. Abre el enlace y escribe y confirma una contraseña nueva de al menos
   12 caracteres y hasta 72 bytes UTF-8. El enlace vence a los 30 minutos y
   solo puede utilizarse una vez.
4. Vuelve a iniciar sesión. Si el enlace venció o ya se usó, solicita otro;
   si no llega el correo, contacta al administrador. No compartas el enlace.

El envío de prueba de SES llegó al destinatario, pero aún está pendiente probar
este recorrido completo de recuperación con una cuenta autorizada.

### Preferencias de notificaciones

En **Notificaciones** puedes habilitar o deshabilitar avisos informativos y
operativos por correo. Los avisos de seguridad, como cambios de contraseña y
estado de cuenta, no se deshabilitan con esa preferencia.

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

Los combos multiproducto ZKONG todavía no están disponibles en V2. Si una
etiqueta forma parte de un combo existente, no la desvincules ni reasignes
desde V2; consulta a soporte. La aceptación del proveedor no confirma que la
pantalla física se haya actualizado.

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

## 8) Precios administrados mediante listas

La administración de listas de precios corresponde al portal administrador.
Las migraciones 021 y 022 ya están aplicadas a RDS, pero la API pública devolvió
200 en raíz, readiness y health. Ambos portales muestran su pantalla de acceso
V2, pero no se verificaron rutas autenticadas. Espera la confirmación del
operador antes de usar esta función en producción. Una vez desplegada, una lista
activa asignada a la tienda y al canal ESL puede prevalecer sobre el precio base
del producto al publicar la etiqueta. Por eso, un cambio de precio hecho desde el portal cliente no
necesariamente cambiará el importe enviado a una etiqueta si hay una lista
activa aplicable.

Antes de cambiar un precio, confirma con el administrador de tu empresa si el
producto está cubierto por una lista. La activación o desactivación de una lista
no publica automáticamente todos sus precios: solicita la publicación y revisa
el resultado del evento. La respuesta positiva del proveedor tampoco confirma
por sí sola el cambio físico de la pantalla.

