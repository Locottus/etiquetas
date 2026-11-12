# Servicio SMTP transaccional

Servicio independiente para Fast-Price y otros proyectos: API Node.js/TypeScript,
Postfix y OpenDKIM. El ejemplo usa `admin.fast-price.com` para HTTPS y
`fast-price.com` para el remitente; son configurables por separado.

**Estado:** se preparan los archivos de despliegue. No se modifican Nginx, DNS,
certificados ni otros servicios automáticamente. La aceptación de Postfix no
demuestra que el destinatario haya recibido el correo.

## Requisitos

- Servidor Linux con Docker, Docker Compose, Nginx, OpenSSL y acceso administrativo.
- Un virtual host HTTPS y certificado válidos para el hostname público.
- Dominio de envío controlado y acceso a sus registros DNS.
- Puerto y subred Docker disponibles; los ejemplos usan `127.0.0.1:5090` y
  `172.29.56.0/24`. La red debe permitir salida a Internet para Postfix.
- Para entrega directa: salida TCP 25 permitida, IP pública estable, hostname
  válido, PTR y reputación adecuados. AWS puede restringir el puerto 25.
- Alternativamente, un relay SMTP que acepte STARTTLS y autenticación SASL.

Antes de desplegar, inspeccionar los contenedores, redes, puertos y configuración
Nginx existentes. No reutilizar un nombre de proyecto, puerto o subred que ya
estén en uso. No modificar otros virtual hosts ni recrear contenedores ajenos.

## Configuración

Desde esta carpeta en el servidor:

```sh
cp .env.example .env
chmod 600 .env
mkdir -p secrets
chmod 700 secrets
openssl rand -hex 32
```

Copiar el valor generado a `SMTP_API_TOKEN` en `.env` de forma segura. No usar
credenciales publicadas en conversaciones ni guardar secretos en Git. La API
exige un token de al menos 32 caracteres, pero la longitud no demuestra su
entropía: generarlo con 256 bits como en el ejemplo. `.env` y `secrets/` están
ignorados por Git. Las variables de entorno de contenedores también son visibles
para administradores de Docker; limitar ese acceso. Rotar el token modificando
`.env` y recreando solamente `smtp-api` con `docker compose up -d smtp-api`.

Variables principales en `.env.example`:

| Variable | Uso |
|---|---|
| `COMPOSE_PROJECT_NAME` | Nombre aislado de la instalación; cambiarlo para cada proyecto en el mismo host. |
| `SMTP_PUBLIC_BASE_URL` | Hostname público, sin esquema ni ruta; no configura Nginx automáticamente. |
| `SMTP_API_TOKEN` | Token Bearer del servicio; obligatorio, sin valor predeterminado. |
| `SMTP_SENDER_DOMAIN`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` | Dominio y remitente permitido; el correo debe pertenecer al dominio. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Conexión de la API a Postfix; normalmente `smtp-server`, `25`, `false`. |
| `SMTP_CONNECTION_TIMEOUT`, `SMTP_GREETING_TIMEOUT`, `SMTP_SOCKET_TIMEOUT` | Tiempos de espera de Nodemailer en milisegundos. |
| `SMTP_API_BIND_PORT` | Puerto publicado para Nginx, ligado exclusivamente a `127.0.0.1`. |
| `SMTP_NETWORK_SUBNET`, `SMTP_API_IP`, `SMTP_SERVER_IP` | Subred privada y direcciones fijas distintas, dentro de esa subred y sin conflictos con otras redes; Postfix permite la IP de la API. |
| `SMTP_MAX_RECIPIENTS`, `SMTP_MAX_BULK_MESSAGES` | Límites por mensaje y por solicitud masiva. |
| `SMTP_MAX_ATTACHMENT_BYTES`, `SMTP_MAX_TOTAL_ATTACHMENT_BYTES` | Límites de adjuntos decodificados en bytes. |
| `SMTP_MESSAGE_SIZE_LIMIT` | Límite del mensaje MIME en bytes en Postfix; considerar el aumento de tamaño por base64 y los encabezados. |
| `SMTP_JSON_LIMIT` | Límite del JSON; debe contemplar el incremento de tamaño de base64 y coincidir con Nginx. |
| `SMTP_RATE_WINDOW_MS`, `SMTP_RATE_MAX` | Límite por IP y ventana en memoria, por proceso. Detrás de Nginx todos los clientes comparten el límite. |
| `SMTP_MYHOSTNAME`, `DKIM_SELECTOR` | Hostname SMTP y selector de firma DKIM. |
| `SMTP_DELIVERY_MODE` | `direct` o `relay`. |
| `SMTP_RELAY_HOST`, `SMTP_RELAY_PORT`, `SMTP_RELAY_USER` | Datos del relay cuando se selecciona `relay`. |

Para relay, colocar únicamente la contraseña en `secrets/relay_password`,
restringir los permisos del archivo y configurar host, puerto y usuario en
`.env`. La contraseña no puede contener espacios ni saltos de línea internos.
Usar terminaciones LF, no CRLF, si el archivo termina con un salto de línea.
Postfix verifica TLS y exige autenticación. No escribir credenciales en el
repositorio ni en la línea de comandos. Los puertos SMTPS implícitos no están
configurados por esta integración.

El envío utiliza exclusivamente el remitente configurado, no uno suministrado
por el cliente. Postfix no publica puertos SMTP en el host y acepta SMTP solo
de la IP asignada a la API y localhost. Docker y el host son parte del límite de
confianza: quien pueda administrar Docker o alterar la red puede eludir ese
aislamiento. El enlace interno API-Postfix no usa TLS; el TLS saliente hacia
los destinatarios o el relay se configura por separado. No adjuntar contenedores
no confiables a la red de correo.

## DNS, DKIM y entregabilidad

Antes de modificar DNS, revisar los registros existentes del dominio de envío.
No crear un segundo SPF ni reemplazar sin análisis las autorizaciones existentes.
Autorizar en el SPF la IP de salida o proveedor utilizado y configurar DMARC
compatible con la alineación del remitente y DKIM. MX solo es necesario si el
dominio debe recibir correo. En entrega directa, revisar registros A/AAAA,
hostname SMTP, PTR del proveedor de la IP y su concordancia; no apuntar un A a
una IP que no se controle.

Consulta DNS de referencia del 12 de noviembre de 2026 (volver a verificar
antes del despliegue): `fast-price.com` tenía un SPF que incluye Google y un MX
de Google; no deben eliminarse al añadir un nuevo emisor. No se encontró TXT para
`_dmarc.fast-price.com` ni para `mail._domainkey.fast-price.com`. Tampoco se
encontró un registro A para el hostname SMTP de ejemplo `mail.fast-price.com`.
El A consultado de `admin.fast-price.com` tenía un PTR genérico de EC2, no el
hostname SMTP de ejemplo. Esto no demuestra qué IP de salida tendrá Postfix ni
que el puerto 25 esté habilitado.

OpenDKIM crea una clave de 2048 bits por dominio y selector en un volumen
persistente al iniciar por primera vez. Obtener el registro público con:

```sh
docker compose exec -T smtp-server sh -c 'cat "/var/lib/smtp-dkim/$SMTP_SENDER_DOMAIN/$DKIM_SELECTOR/$DKIM_SELECTOR.txt"'
```

Publicar el TXT que aparece en ese archivo, verificar propagación y conservar la
clave privada. Comprobar primero que el selector no pertenezca a otro sistema;
si ya está ocupado, elegir otro sin reemplazar su registro. Cambiar dominio o
selector genera otra clave; publicar y verificar el nuevo TXT antes de enviar.
Para relevo externo, confirmar que este preserve
la firma y consultar la configuración SPF/DKIM exigida por el proveedor.
No se declara `DELIVERED` ni `BOUNCED`: esta implementación no consume
confirmaciones de entrega ni rebotes. Postfix mantiene su cola y realiza sus
propios reintentos de entrega. Una aceptación SMTP indica aceptación en cola,
no entrega al buzón.

## Despliegue y Nginx

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 smtp-server smtp-api
```

El proyecto crea volúmenes para la cola Postfix, claves DKIM e historial SQLite.
No usar `docker compose down -v` si se desea conservarlos. Respaldar esos
volúmenes de forma consistente y protegerlos; la cola puede contener mensajes y
adjuntos. Los logs de Postfix pueden incluir direcciones, incluidas las Bcc.
Aplicar controles de acceso, retención y rotación de logs.

Revisar el archivo `nginx/smtp-location.conf` e incorporar su contenido en el
`server` HTTPS **existente** de `admin.fast-price.com` (o el hostname elegido).
No crea un virtual host ni modifica certificados. Ajustar el puerto de loopback
si se cambió `SMTP_API_BIND_PORT` y el límite de Nginx si se cambia
`SMTP_JSON_LIMIT`. El proxy conserva el prefijo `/smtp`. Revisar la configuración
completa con `nginx -t` y recargar Nginx solo tras una validación exitosa y
conforme al procedimiento del servidor. Para otra instalación actualizar el
hostname, DNS, certificados, remitente y fragmento Nginx correspondientes.

Envíos masivos se procesan secuencialmente; una solicitud lenta puede exceder el
timeout del proxy. Ajustar límites y timeout del proxy tras medir la operación.
No reenviar una petición con otra clave a ciegas después de un timeout.

## API

Todos los endpoints requieren `Authorization: Bearer <SMTP_API_TOKEN>`, incluido
`GET /smtp/health`. `GET /smtp/api/v1/status` verifica la conexión SMTP.
La primera versión usa un único token compartido: no identifica aplicaciones
individuales ni implementa permisos por aplicación o respuestas 403 por rol.
Las peticiones de envío requieren `Idempotency-Key` (1-128 caracteres
alfanuméricos, `.`, `_`, `:` o `-`). Conservar la misma clave para reintentos de
la misma operación. Reutilizarla con datos diferentes produce 409.

```json
{
  "to": ["cliente@example.com"],
  "cc": ["supervisor@example.com"],
  "bcc": ["auditoria@example.com"],
  "subject": "Notificación",
  "bodyHtml": "<h1>Hola</h1><p>Mensaje de prueba.</p>",
  "text": "Hola. Mensaje de prueba.",
  "attachments": [{
    "filename": "documento.pdf",
    "contentType": "application/pdf",
    "contentBase64": "BASE64_DEL_ARCHIVO"
  }]
}
```

`to` admite una dirección o arreglo no vacío; `cc` y `bcc` son opcionales y
admiten el mismo formato. `subject` y `bodyHtml` son obligatorios para el modo
HTML; `text` y `attachments` son opcionales. Se admiten PDF, PNG, JPEG, GIF,
DOCX y XLSX, verificando extensión, MIME declarado y contenido. Bcc se transmite
en el sobre SMTP, no como encabezado visible a los destinatarios.

Como alternativa a `bodyHtml`, enviar `template` y `data`; `subject` es opcional:

```json
{"to":"cliente@example.com","template":"welcome","data":{"nombre":"Carlos","empresa":"Fast-Price"}}
```

Plantillas disponibles: `welcome` requiere `nombre` y `empresa`; las plantillas
`password-reset`, `account-verification`, `notification`, `invoice` y
`system-alert` requieren `mensaje`. Las variables se escapan como texto HTML.

`POST /smtp/api/v1/emails/send-bulk` recibe `{"messages":[...]}` con una
dirección `to` por mensaje. Cada elemento se valida y procesa por separado;
retorna HTTP 207 con el resultado de cada índice. Se permite `cc` y `bcc` por
elemento, sujetos al límite total de destinatarios. Una repetición de lote devuelve
409 y no vuelve a enviarlo, incluso si fue parcial; revisar los resultados y
estados antes de crear un lote nuevo.

`202` y `SENT_TO_SMTP` significan que Postfix aceptó el mensaje. Consultar
`GET /smtp/api/v1/emails/:id` con el identificador de la respuesta. `UNKNOWN`
significa que pudo haberse aceptado parcialmente o que ocurrió un fallo,
interrupción o timeout durante el envío: investigar la cola y logs antes de
decidir cualquier reenvío. La API no reintenta automáticamente esas solicitudes.
La clave y estado se guardan en SQLite sin el cuerpo ni adjuntos; los registros
en `RECEIVED` pasan a `UNKNOWN` tras reiniciar. Este mecanismo está diseñado
para una sola instancia de API y no distribuye límites entre réplicas.

## Ejemplos de consumo

Los siguientes ejemplos usan variables de entorno locales `SMTP_API_TOKEN`,
`SMTP_URL` (por ejemplo `https://admin.fast-price.com/smtp`) y `EMAIL_TO`.
Usar claves de idempotencia nuevas por operación. Proteger las variables y
evitar imprimirlas; en producción no pasar el token al navegador.

**cURL** (la expansión del shell puede ser visible a otros procesos locales):

```sh
curl -X POST "$SMTP_URL/api/v1/emails/send" \
  -H "Authorization: Bearer $SMTP_API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: ejemplo-001" \
  --data "{\"to\":\"$EMAIL_TO\",\"subject\":\"Prueba\",\"bodyHtml\":\"<p>Hola</p>\"}"
```

**Node.js**:

```js
const response = await fetch(`${process.env.SMTP_URL}/api/v1/emails/send`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.SMTP_API_TOKEN}`, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  body: JSON.stringify({ to: process.env.EMAIL_TO, subject: 'Prueba', bodyHtml: '<p>Hola</p>' })
});
if (!response.ok) throw new Error(`SMTP API: ${response.status}`);
console.log(await response.json());
```

**Angular:** enviar el formulario a un backend propio autenticado; el backend
aplica sus autorizaciones y llama a esta API con el token. No colocar el token
en código Angular, configuración pública ni almacenamiento del navegador. Por
ejemplo, desde un servicio Angular con `HttpClient` inyectado:

```ts
return this.http.post('/api/notifications', {
  to: 'cliente@example.com', subject: 'Prueba', bodyHtml: '<p>Hola</p>'
});
```

La ruta `/api/notifications` pertenece al backend consumidor y debe
implementarse y autorizarse allí; no la expone este servicio SMTP.

**C# / .NET**:

```csharp
using System.Net.Http.Headers;
using System.Net.Http.Json;

using var client = new HttpClient();
client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Environment.GetEnvironmentVariable("SMTP_API_TOKEN"));
client.DefaultRequestHeaders.Add("Idempotency-Key", Guid.NewGuid().ToString());
var response = await client.PostAsJsonAsync($"{Environment.GetEnvironmentVariable("SMTP_URL")}/api/v1/emails/send",
    new { to = Environment.GetEnvironmentVariable("EMAIL_TO"), subject = "Prueba", bodyHtml = "<p>Hola</p>" });
response.EnsureSuccessStatusCode();
```

**Python** (biblioteca estándar):

```python
import json, os, urllib.request, uuid
payload = json.dumps({"to": os.environ["EMAIL_TO"], "subject": "Prueba", "bodyHtml": "<p>Hola</p>"}).encode()
request = urllib.request.Request(os.environ["SMTP_URL"] + "/api/v1/emails/send", data=payload, method="POST",
    headers={"Authorization": "Bearer " + os.environ["SMTP_API_TOKEN"], "Content-Type": "application/json", "Idempotency-Key": str(uuid.uuid4())})
with urllib.request.urlopen(request) as response:
    print(response.read().decode())
```

## Pruebas y diagnóstico

Ejecutar pruebas locales con Node.js 24:

```sh
cd smtp-api
npm ci
npm test
```

Antes de aceptar el despliegue, comprobar desde el entorno real: salud y
autenticación de la API a través de HTTPS, aislamiento SMTP y ausencia de open
relay, persistencia de cola tras reiniciar, DNS SPF/DKIM/DMARC y entrega a
direcciones controladas de Gmail y Outlook revisando sus encabezados. Estas
pruebas requieren acceso a la infraestructura y buzones reales.

Para diagnóstico, consultar `docker compose ps`, logs y `docker compose exec
smtp-server postqueue -p`; proteger su salida. Si falla la entrega revisar la
cola, salida TCP, DNS, reputación y logs de Postfix. Si falla la API, revisar
el estado de contenedores, configuración, límites, token y conectividad SMTP.
