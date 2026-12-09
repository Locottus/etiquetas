# Manual de Usuario — Administrador V2

> El chat de IA es experimental. El 28/11/2026 se probó una conversación en el
> portal público de administrador. La navegación sugerida y el resaltado descritos
> abajo están implementados y probados localmente, pero todavía no desplegados.
> Antes de ampliar su uso deben aprobarse privacidad, precios y presupuestos.

## 1) URL oficial

- Portal administrador: https://admin.fast-price.com/

La disponibilidad de esta dirección no se confirmó en la última comprobación.
`www.admin.fast-price.com` no resolvió por DNS; confirmar la URL operativa.

## 2) Acceso

1. Ingresar con usuario y contraseña.
2. Validar que el rol sea administrador.
3. Confirmar empresa objetivo antes de ejecutar acciones de precios, promociones o exportación.

### Usuarios y contraseñas

En **Usuarios**, un administrador autenticado puede crear cuentas, cambiar su
propia contraseña con la actual o restablecer la de otro usuario. Al cambiar una
contraseña se cierran las sesiones afectadas. Las contraseñas requieren al menos
12 caracteres y hasta 72 bytes UTF-8.

V2 tiene configurados avisos por correo para la creación de usuarios y cambios
de contraseña. La invitación no incluye la contraseña; entrégala por un canal
seguro. La recuperación de contraseña desde la pantalla de acceso de Admin aún
no está implementada: contacta a otro administrador autorizado. Está pendiente
probar los avisos y la recuperación funcional de extremo a extremo.

## 3) Módulos principales

- **Users**: gestión de usuarios.
- **Operations**: monitoreo operativo.
- **Provider Connections / Resources**: conexiones, importaciones, templates, media y access points.
- **Prices**: gestión comercial de precios y promociones.
- **Asistente IA**: chat de diagnóstico y configuración del proveedor, tarifas y presupuestos.

### Combos ZKONG

Los combos multiproducto todavía no están disponibles en V2. En esta versión del
código, la importación de una tienda que detecta un combo se rechaza con
`PROVIDER_MULTIPRODUCT_UNSUPPORTED`, antes de importar datos. Una conciliación
individual que encuentra un combo permanece sin resolver. No desvincule ni
reasigne desde V2 etiquetas de combos existentes; contacte a soporte. Estos
cambios locales no implican un despliegue ni una prueba física.

### Asistente IA

La opción aparece para administradores de plataforma cuando el backend anuncia
`aiAssistant`.

El botón **Asistente IA** de la barra superior abre además un chat de plataforma
que permanece visible al cambiar de sección. Puede responder con una propuesta
de navegación: pulse **Abrir sección sugerida** y confirme el destino. El cambio
de sección puede descartar filtros y cambios sin guardar; no ejecuta acciones de
modificación. El asistente recibe la sección actual y descripciones aprobadas de
la interfaz, no capturas ni valores de formularios. Sus herramientas autorizadas
pueden consultar datos y enviarlos a DeepSeek. Las propuestas no se restauran
al reabrir el historial; vuelva a solicitarlas si hace falta.

En las secciones con controles aprobados, el asistente puede proponer
**Mostrar control**. Al pulsarlo, el elemento se resalta durante diez segundos
y el panel se minimiza para dejarlo visible; use **Volver al chat** para
continuar. El resaltado no pulsa botones ni modifica formularios. Solo se
comparte el identificador de los controles visibles aprobados y si están
habilitados, no sus valores. La cobertura inicial incluye búsqueda, usuarios,
precios y operaciones; no todas las pantallas tienen controles registrados.

La configuración registrada en RDS establece un presupuesto provisional global
de USD 20 mensuales y USD 5 mensuales para cada empresa existente. Desde el
25/11/2026, el proveedor, el presupuesto global y las empresas activas Aldana
Store y Damas estaban habilitados en el runtime local. La empresa QA inactiva
seguía deshabilitada según la verificación del 25/11. La clave DeepSeek está
guardada cifrada y la interfaz solo indica que está configurada; nunca muestra
el valor. Estos importes son
provisionales y deben revisarse antes de ampliar el uso público. El contacto
configurado entonces era «Contacte al administrador de Fast-Price» y puede
reemplazarse por empresa.

1. Use **Chat de diagnóstico** para consultar ayuda, colas, procesos y alertas
   agregadas de la plataforma. Si el soporte IA está habilitado, seleccione explícitamente una
   empresa en la sección de presupuestos y elija **Soporte de empresa**. En ese
   ámbito puede preguntar por el estado de sincronización o una operación
   mediante su UUID o identificador de correlación. El acceso de soporte se audita y consume la cuota de esa
   empresa. Cambiar de ámbito interrumpe la recepción de una respuesta en curso;
   el consumo del proveedor podría quedar pendiente de conciliación.
2. Configure el modelo, límites de respuesta, tiempo de espera y clave DeepSeek.
   La clave guardada nunca se muestra; deje el campo vacío para conservarla.
   La prueba del proveedor realiza una llamada real y consume presupuesto global.
   Si una clave se expuso, rótela antes de continuar usando el servicio.
3. Configure el presupuesto mensual global en USD y las tarifas por millón de
   tokens del proveedor y comerciales por separado. Los importes admiten hasta
   seis decimales. El consumo global usa el costo estimado del proveedor; el de
   cada empresa usa la tarifa comercial. No son una garantía de la factura. Las
   tarifas pico iniciales son una estimación conservadora: fuera de las horas
   pico pueden sobrestimar el consumo de ambas cuotas. Revise las tarifas
   vigentes de DeepSeek antes de habilitar el servicio y cuando cambien.
4. Busque y seleccione una empresa, configure su límite mensual, contacto de
   soporte y habilitación, y guarde los cambios. El contacto se configura por
   empresa, no como un valor global. Las recargas adicionales aplican solo al mes UTC
   vigente; el saldo no utilizado vence al finalizarlo. Las empresas nuevas
   aún requieren configurar su cuota y contacto manualmente.
5. Revise las solicitudes que requieren atención. Concilie únicamente una
   solicitud `unknown` con los tokens y evidencia verificados del proveedor.
   Una solicitud `reserved` no puede conciliarse directamente en esta pantalla:
   requiere recuperación operativa supervisada y fuera de línea según el
   procedimiento del backend. La reserva se conserva hasta conciliar con
   evidencia. No indique cero sin evidencia.

Si una recarga pierde la respuesta, conserve la pestaña, seleccione la misma
empresa y reintente el mismo importe: se reutiliza su identificador. No agregue
otra recarga ni cierre la sesión del navegador antes de verificarla. La
protección guardada es por pestaña, no entre navegadores ni dispositivos; al
cambiar el mes UTC se bloquea el reintento y el operador debe consultar el
registro auditado antes de limpiar la sesión o emitir una nueva recarga. La
pantalla no ofrece aún un historial detallado de recargas.

## 4) Gestión de precios y promociones (Prices)

En la vista **Precios**:

- Crear precio por producto/sucursal.
- Programar cambios de precio.
- Ver cambios programados y reintentar fallidos.
- Crear promociones.
- Publicar precio a ESL.
- Revisar eventos de publicación.

### Listas de precios por tienda y canal

> **Disponibilidad:** las migraciones 021 y 022 ya se aplicaron a RDS y el
> backend local fue actualizado. La API pública responde 200 en raíz, readiness
> y health. El portal público muestra la pantalla de acceso V2, pero no se
> probaron las vistas autenticadas ni el flujo de listas. Confirma con el
> operador y prueba el flujo antes de usar listas en producción.

1. Crea una lista desde **Precios**. Nace inactiva.
2. Con la lista inactiva, agrega al menos un precio de producto y una asignación.
   El precio puede aplicar a toda la lista o a una tienda concreta. La asignación
   debe indicar una tienda, un canal o ambos; el canal se normaliza a minúsculas
   (por ejemplo, `esl`).
3. Revisa las prioridades. Un número menor tiene prioridad dentro del mismo
   nivel de especificidad. Una asignación tienda+canal prevalece sobre una
   asignación de una sola dimensión. Para el artículo, el precio de tienda
   prevalece sobre el general.
4. Activa la lista cuando esté completa. La activación se bloquea si no hay
   artículos y asignaciones activos. Para editar una lista activa, desactívala
   primero. Las desactivaciones requieren un motivo de al menos tres caracteres.
5. Consulta el historial para verificar actor, cambio, motivo y correlación.
   Las acciones de creación y cambio de estado quedan auditadas.

La resolución se hace por empresa, tienda, canal y vigencia. Actualmente `esl`
es el canal con publicación integrada. Los demás canales pueden resolver un
precio, pero no tienen un publicador externo conectado.

**Activar o desactivar una lista no publica automáticamente los precios vigentes
a las etiquetas.** Después de un cambio, publica los productos afectados desde
la operación de publicación disponible y revisa sus eventos. La aceptación del
proveedor no confirma que la pantalla física haya cambiado; usa la confirmación
manual cuando corresponda. La publicación masiva de una lista completa sigue
pendiente.

## 5) Exportación Excel (Administrador)

En la vista **Precios** se agregaron botones:

- **Exportar productos (Excel)**
- **Exportar etiquetas (Excel)**

Estos descargan archivos `.xlsx` reales desde backend, respetando autenticación y alcance por empresa.

## 6) Validaciones clave

- No usar una empresa equivocada para operaciones masivas.
- No compartir credenciales.
- Verificar estado de publicación: una aceptación de proveedor no implica verificación física en etiqueta.

## 7) Endpoints backend usados por la UI (referencia)

- `GET /api/v2/admin/exports/products.xlsx?companyId=<uuid>`
- `GET /api/v2/admin/exports/labels.xlsx?companyId=<uuid>`
- `GET /api/v2/companies/:companyId/price-lists`
- `POST /api/v2/companies/:companyId/price-lists`
- `POST /api/v2/companies/:companyId/price-lists/:priceListId/items`
- `POST /api/v2/companies/:companyId/price-lists/:priceListId/assignments`
- `PATCH /api/v2/companies/:companyId/price-lists/:priceListId/status`
- `GET /api/v2/companies/:companyId/price-lists/:priceListId/history`

