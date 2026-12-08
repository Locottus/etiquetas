# Correo opcional de backend V2

## Alcance

Referencia funcional: el proyecto local `twilio-email-api`, basado en Twilio SendGrid. V2 conserva HTML, texto y adjuntos base64, pero utiliza la API HTTPS oficial de SendGrid mediante `fetch` con timeout y sin redirecciones. No depende del SDK que presentaba un aviso de seguridad transitivo.

La API administrativa de correo sigue siendo solo de backend y está deshabilitada por defecto. El mismo servicio de cola cifrada se reutiliza ahora para notificaciones de negocio generadas centralmente por `NotificationService`; la UI de recuperación de contraseña y preferencias informativas está en el portal de cliente. La arquitectura AWS y las limitaciones de eventos están descritas en [Notificaciones AWS](./NOTIFICACIONES_AWS.md).

## Configuracion futura

| Variable | Uso |
| --- | --- |
| `V2_EMAIL_ENABLED` | `false` por defecto. Habilita explícitamente la cola y el worker |
| `V2_EMAIL_PROVIDER` | `sendgrid` (predeterminado compatible) o `ses` |
| `V2_SENDGRID_API_KEY` | Secreto de SendGrid proporcionado al proceso, nunca en el navegador |
| `AWS_REGION` | Región del proveedor SES seleccionado; predeterminada `us-east-1` |
| `V2_EMAIL_FROM` | Remitente verificado por SendGrid o SES; el solicitante no puede sustituirlo |
| `V2_EMAIL_RETENTION_DAYS` | Retencion del cuerpo cifrado, 1 a 90 dias; predeterminado 7 |
| `V2_SECRET_ENCRYPTION_KEY` | Clave AES-256-GCM existente para cifrar mensajes pendientes |

No se copian secretos del proyecto de referencia. Mantenga el correo deshabilitado hasta verificar proveedor, remitente, cifrado, IAM y configuración de despliegue.

## Rutas

Todas requieren JWT V2 de `platform_admin`, incluida la consulta de salud. No existe relay publico ni autenticacion por secretos en el cuerpo.

| Metodo | Ruta | Resultado |
| --- | --- | --- |
| GET | `/api/v2/admin/mail/health` | `enabled`, `configured`, `provider`; sin claves ni remitentes |
| POST | `/api/v2/admin/mail/send-email` | HTTP 202: mensaje persistido en cola |
| POST | `/api/v2/admin/mail/send-mail` | Alias del contrato de referencia |
| GET | `/api/v2/admin/mail/:id` | Estado y metadatos sin destinatarios, asunto, HTML ni adjuntos |
| POST | `/api/v2/admin/mail/:id/retry` | Reintento administrativo de un rechazo conocido; no admite resultados ambiguos |

Enviar `Idempotency-Key` de 8 a 120 caracteres en cada solicitud de envio. La clave esta acotada al administrador: repetir la misma clave y payload devuelve el mismo mensaje; cambiar el contenido devuelve `409 EMAIL_IDEMPOTENCY_CONFLICT`.

Ejemplo de cuerpo, solo para uso futuro autorizado:

```json
{
  "to": ["recipient@example.com"],
  "subject": "Informe",
  "text": "Contenido de texto",
  "html": "<p>Contenido HTML</p>",
  "attachments": [
    { "filename": "informe.txt", "type": "text/plain", "content": "aG9sYQ==" }
  ]
}
```

Campos opcionales: `cc`, `bcc`, `replyTo`, `companyId`. Si se incluye `from`, debe coincidir exactamente con el remitente configurado. No se admiten URLs de adjuntos, cabeceras arbitrarias, claves API ni `MAIL_SECRET` en el cuerpo.

## Limites y seguridad

- Hasta 25 destinatarios en total entre to/cc/bcc; se rechazan duplicados.
- Asunto de hasta 200 caracteres sin saltos de linea; HTML/texto de hasta 128 KiB cada uno.
- Hasta cinco adjuntos, 512 KiB decodificados en total, base64 canonico y nombres sin rutas.
- El limite JSON de la API sigue siendo 1 MiB. Una solicitud excesiva devuelve HTTP 413 con correlacion.
- Limite de 30 solicitudes de envio/reintento por administrador y minuto.
- La cola `esl_email_jobs` cifra destinatarios, cuerpo y adjuntos con AAD ligada al UUID del mensaje.
- Despues de la aceptacion se elimina el cuerpo cifrado. Los metadatos de idempotencia se conservan para no duplicar envios.
- Los cuerpos vencidos de mensajes pendientes/rechazados/ambiguos se purgan al ejecutar el worker; los pendientes vencidos pasan a failed. Con email deshabilitado no corre el worker ni hay envios automaticos.
- `npm run secrets:rotate` incluye los mensajes pendientes, ademas de las credenciales de proveedores. Mantener la clave anterior hasta completar ambas rotaciones.
- Errores y respuestas nunca incluyen el payload o el detalle nativo de SendGrid.

## Entrega y recuperacion

Estados: `queued`, `sending`, `accepted`, `failed`, `unknown`.

La respuesta HTTP 202 del API V2 significa **guardado en cola**, no entregado. `accepted` significa SendGrid respondio HTTP 202, no recepcion final en el buzon. Webhooks de entrega/bounce no estan implementados.

Se reintentan automaticamente respuestas 429 conocidas hasta el limite acotado. Timeout, fallo de red, respuesta 5xx o lease vencido pasan a `unknown`: el mensaje puede haber sido aceptado y no se vuelve a enviar automaticamente. El endpoint de reintento tambien bloquea `unknown`.

Si una persistencia falla despues de que SendGrid acepto, la operacion queda ambigua en vez de enviarse de nuevo. Investigar correlacion y registros del fabricante antes de emitir una nueva intencion. No borrar claves de idempotencia para forzar un reenvio.

Las pruebas usan transportes inyectados. No se enviaron correos reales ni se conecto este modulo a eventos de negocio.