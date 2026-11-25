# Manual de Usuario — Administrador V2

> El asistente de IA está implementado y marcado como experimental. En el
> runtime local respaldado por RDS fue habilitado el 25/11/2026. Antes de
> liberarlo públicamente deben aprobarse privacidad, precios y presupuestos, y
> verificarse el despliegue de ambos portales.

## 1) URL oficial

- Portal administrador: https://admin.fast-price.com/

## 2) Acceso

1. Ingresar con usuario y contraseña.
2. Validar que el rol sea administrador.
3. Confirmar empresa objetivo antes de ejecutar acciones de precios, promociones o exportación.

## 3) Módulos principales

- **Users**: gestión de usuarios.
- **Operations**: monitoreo operativo.
- **Provider Connections / Resources**: conexiones, importaciones, templates, media y access points.
- **Prices**: gestión comercial de precios y promociones.
- **Asistente IA**: chat de diagnóstico y configuración del proveedor, tarifas y presupuestos.

### Asistente IA

La opción aparece para administradores de plataforma cuando el backend anuncia
`aiAssistant`. En esta pantalla:

La configuración registrada en RDS establece un presupuesto provisional global
de USD 20 mensuales y USD 5 mensuales para cada empresa existente. Desde el
25/11/2026, el proveedor, el presupuesto global y las empresas activas Aldana
Store y Damas están habilitados en el runtime local. La empresa QA inactiva
sigue deshabilitada. La clave DeepSeek está guardada cifrada y la interfaz solo
indica que está configurada; nunca muestra el valor. Estos importes son
provisionales y deben revisarse antes de publicación pública. El contacto actual
es «Contacte al administrador de Fast-Price» y puede reemplazarse por empresa.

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

