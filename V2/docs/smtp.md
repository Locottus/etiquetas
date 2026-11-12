# PROMPT: Desarrollo de servicio SMTP transaccional para Fast-Price

## 1. Objetivo del proyecto

Desarrollar e implementar un servicio centralizado de envío de correos electrónicos para Fast-Price, desplegado en un servidor Linux que actualmente dispone de Docker, Docker Compose y Nginx.

El servicio deberá estar compuesto por dos contenedores Docker independientes:

1. **SMTP API:** Backend Node.js con TypeScript que expone una API REST para recibir solicitudes de envío de correos.
2. **SMTP Server:** Servidor de correo Postfix que recibe los mensajes del backend Node.js y realiza su entrega a los destinatarios.

El servicio deberá publicarse mediante HTTPS utilizando un dominio configurable por entorno en `docker-compose.yaml`:

`https://${SMTP_PUBLIC_BASE_URL}/smtp`

Ejemplos:
- `https://admin.fast-price.com/smtp`
- `https://mail.hh-consultingservices.com/smtp`

La solución debe ser modular, segura, escalable y reutilizable por otros sistemas y aplicaciones.

## 2. Arquitectura requerida

### Contenedor 1: smtp-api

Tecnologías:
- Node.js.
- TypeScript.
- Express.js.
- Nodemailer.
- Docker.
- Winston o Pino para logging.
- Zod para validación de solicitudes.

Responsabilidades:

- Exponer los endpoints REST.
- Autenticar las solicitudes mediante un token secreto.
- Validar direcciones de correo electrónico.
- Construir mensajes y plantillas HTML.
- Enviar los mensajes al servidor Postfix mediante SMTP interno.
- Registrar los resultados de envío.
- Gestionar errores y excepciones.
- Implementar límites de solicitudes.
- Evitar envíos duplicados mediante identificadores de idempotencia.

Puerto interno: 3000.

### Contenedor 2: smtp-server

Tecnología principal:
- Postfix sobre Linux.

Responsabilidades:

- Recibir mensajes del contenedor smtp-api.
- Gestionar la cola SMTP.
- Realizar la entrega de correos electrónicos.
- Gestionar reintentos de entrega.
- Registrar errores de entrega.
- Soportar TLS cuando corresponda.
- Evitar convertirse en un Open Relay.
- Permitir configurar dominios y remitentes autorizados.

Puerto SMTP interno: 25.

El servidor SMTP no debe exponerse públicamente mediante Docker ni publicar los puertos 25, 465 o 587 en el host.

La comunicación entre ambos contenedores se realizará mediante una red privada Docker denominada `fast-price-mail-network`.

El contenedor SMTP solamente aceptará mensajes desde el backend autorizado.

## 3. Dominio y publicación mediante Nginx

El servicio deberá utilizar:

`https://${SMTP_PUBLIC_BASE_URL}/smtp`

Endpoints propuestos:

| Método | Endpoint | Función |
|---|---|---|
| GET | /smtp/health | Estado del servicio |
| POST | /smtp/api/v1/emails/send | Envío de correo |
| POST | /smtp/api/v1/emails/send-bulk | Envío a múltiples destinatarios |
| GET | /smtp/api/v1/emails/:id | Consultar estado de solicitud |
| GET | /smtp/api/v1/status | Estado operativo |

Configurar Nginx como reverse proxy hacia el contenedor Node.js.

IMPORTANTE:
- No reemplazar la configuración existente de Nginx.
- No modificar otros virtual hosts.
- No alterar los certificados SSL existentes.
- Incorporar únicamente la configuración necesaria para la ruta `/smtp`.
- Preservar el funcionamiento actual del dominio que se configure en `SMTP_PUBLIC_BASE_URL`.
- Configurar correctamente el manejo de rutas y encabezados HTTP.
- Establecer límites de tamaño de solicitudes y tiempos de espera razonables.

El dominio no debe quedar hardcodeado en la aplicación ni en el documento final de despliegue; debe declararse en `docker-compose.yaml` mediante variable de entorno.

El certificado HTTPS debe continuar siendo administrado por la infraestructura Nginx existente.

## 4. Seguridad y autenticación

La API deberá utilizar autenticación mediante token secreto.

Formato de autenticación:

`Authorization: Bearer <SMTP_API_TOKEN>`

El token deberá:

- Ser generado mediante un generador criptográficamente seguro.
- Tener al menos 256 bits de entropía.
- Configurarse mediante variables de entorno o Docker Secrets.
- No estar escrito directamente en el código fuente.
- No estar incluido en archivos versionados de Git.
- No aparecer en los logs.
- No estar expuesto en respuestas de la API.
- Poder rotarse sin modificar el código.

La clave `SMTP_API_TOKEN` debe declararse como variable de entorno en `docker-compose.yaml` para el contenedor `smtp-api` (o montarse como Docker Secret).

La API deberá rechazar cualquier solicitud que no tenga un token válido.

Código HTTP:
- 401: token inexistente o inválido.
- 403: aplicación sin permisos.
- 429: límite de solicitudes excedido.

El token compartido durante la especificación es únicamente una referencia histórica. NO utilizarlo como credencial de producción. Generar uno nuevo.

Agregar protección contra:
- Open Relay.
- SMTP spoofing.
- Inyección de encabezados.
- Abuso de envío masivo.
- Spam.
- Acceso no autorizado al contenedor SMTP.

## 5. Configuración SMTP

El servicio deberá utilizar un dominio de envío configurable por entorno:

`SMTP_SENDER_DOMAIN`

Remitente predeterminado (configurable):

`notificaciones@fast-price.com`

Nombre del remitente (configurable):

`Fast-Price Notifications`

Configuración mediante variables de entorno:

SMTP_HOST=smtp-server
SMTP_PORT=25
SMTP_SECURE=false
SMTP_SENDER_DOMAIN=fast-price.com
SMTP_FROM_EMAIL=notificaciones@fast-price.com
SMTP_FROM_NAME=Fast-Price Notifications

SMTP_CONNECTION_TIMEOUT=10000
SMTP_GREETING_TIMEOUT=10000
SMTP_SOCKET_TIMEOUT=30000

La arquitectura deberá permitir configurar dos modalidades de entrega:

**Modalidad A: entrega directa**
Postfix realiza la entrega directamente a los servidores de correo de destino.

**Modalidad B: relay SMTP externo**
Postfix utiliza un proveedor SMTP externo configurable para entregar los mensajes.

La modalidad deberá seleccionarse mediante configuración, sin necesidad de modificar el código Node.js.

Para la entrega directa, verificar previamente que AWS permita tráfico saliente por el puerto 25. Documentar las condiciones de IP pública estática, DNS inverso PTR y reputación de IP necesarias.

Si se utiliza relay externo, guardar sus credenciales mediante secretos y nunca incluirlas en el repositorio.

## 6. DNS y autenticación del dominio

Documentar los registros DNS necesarios para garantizar la entregabilidad.

Configurar:

- SPF.
- DKIM.
- DMARC.
- MX cuando corresponda.
- Registro A o hostname del servidor de correo cuando corresponda.
- PTR / Reverse DNS cuando se utilice entrega directa.

No asumir que el registro SPF existente puede reemplazarse sin consecuencias. Analizar primero los registros DNS actuales del dominio configurado.

DKIM deberá implementarse mediante un mecanismo de firma compatible con Postfix, por ejemplo OpenDKIM integrado en el contenedor SMTP, o una solución equivalente.

La configuración debe permitir que los correos enviados sean autenticados por los servidores destinatarios.

## 7. Funcionalidades de la API

### Enviar correo individual

Endpoint:

POST /smtp/api/v1/emails/send

Contrato de payload para el envío (servicio Node.js):

- `to` (requerido): `string` o `string[]`.
- `cc` (opcional): `string` o `string[]`.
- `bcc` (opcional): `string` o `string[]`.
- `subject` (requerido): `string`.
- `bodyHtml` (requerido): `string` con contenido HTML.
- `attachments` (opcional): arreglo de adjuntos (`filename`, `contentType`, `contentBase64`).

Ejemplo de solicitud:

{
  "to": ["cliente@gmail.com"],
  "cc": ["supervisor@empresa.com"],
  "bcc": ["auditoria@empresa.com"],
  "subject": "Bienvenido a Fast-Price",
  "bodyHtml": "<h1>Bienvenido</h1><p>Tu cuenta ha sido creada.</p>",
  "attachments": [
    {
      "filename": "manual.pdf",
      "contentType": "application/pdf",
      "contentBase64": "JVBERi0xLjQKJ..."
    }
  ]
}

Encabezado:

Authorization: Bearer <SMTP_API_TOKEN>

Respuesta esperada:

{
  "success": true,
  "message": "Email accepted for processing",
  "data": {
    "messageId": "uuid",
    "status": "queued"
  }
}

### Envío con plantilla

Permitir utilizar plantillas HTML almacenadas dentro del proyecto.

Ejemplo:

{
  "to": "cliente@gmail.com",
  "template": "welcome",
  "data": {
    "nombre": "Carlos",
    "empresa": "Fast-Price"
  }
}

Implementar inicialmente estas plantillas:

- welcome.html
- password-reset.html
- account-verification.html
- notification.html
- invoice.html
- system-alert.html

Las plantillas deberán ser independientes del código de negocio.

### Envío de múltiples correos

Implementar soporte para envío de múltiples mensajes.

Cada destinatario deberá procesarse individualmente para evitar que una dirección inválida afecte al resto.

Establecer límites configurables de destinatarios por solicitud.

No permitir que una solicitud masiva se convierta en una operación ilimitada.

El payload para `send-bulk` debe reutilizar la misma estructura base del correo (`to`, `cc`, `bcc`, `subject`, `bodyHtml`, `attachments`) por cada mensaje.

### Archivos adjuntos

Soportar:
- PDF.
- Imágenes.
- Documentos.

Validar extensión, tamaño y tipo MIME.

Establecer un límite configurable de tamaño de archivos adjuntos.

## 8. Registro y monitoreo

Implementar logs estructurados.

Registrar:
- Fecha y hora.
- Identificador del mensaje.
- Destinatario.
- Asunto.
- Estado.
- Tiempo de procesamiento.
- Error de entrega cuando corresponda.

Nunca registrar:
- Tokens de autenticación.
- Contraseñas.
- Credenciales SMTP.
- Contenido sensible de los mensajes.

Estados:

- RECEIVED
- QUEUED
- SENT_TO_SMTP
- DELIVERED (solamente cuando exista confirmación real de entrega)
- FAILED
- BOUNCED

Diferenciar correctamente la aceptación SMTP de la entrega efectiva al buzón.

Implementar health checks para ambos contenedores.

## 9. Persistencia

Para la primera versión, utilizar volúmenes Docker persistentes para:

- Cola SMTP de Postfix.
- Configuración SMTP.
- Claves DKIM.
- Logs cuando corresponda.

La API deberá diseñarse para poder incorporar PostgreSQL posteriormente.

Preparar una estructura de persistencia para el historial de mensajes, sin obligar a instalar PostgreSQL si no es necesario para el MVP.

## 10. Estructura del proyecto

Crear una estructura organizada:

smtp-service/
│
├── docker-compose.yaml
├── .env.example
├── .gitignore
├── README.md
│
├── smtp-api/
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── app.ts
│       ├── server.ts
│       ├── config/
│       ├── middleware/
│       ├── controllers/
│       ├── services/
│       │   └── smtp.service.ts
│       ├── validators/
│       ├── templates/
│       ├── routes/
│       ├── utils/
│       └── types/
│
└── smtp-server/
    ├── Dockerfile
    ├── postfix/
    │   ├── main.cf
    │   ├── master.cf
    │   └── transport
    ├── dkim/
    └── scripts/

Adaptar la estructura si existe una alternativa técnicamente superior, siempre manteniendo los dos contenedores principales.

## 11. Docker Compose

Crear un docker-compose.yaml que:

- Levante los dos contenedores.
- Configure la red privada.
- Configure volúmenes persistentes.
- Utilice restart: unless-stopped.
- Implemente health checks.
- Configure límites razonables de recursos.
- Utilice variables de entorno.
- Evite publicar puertos SMTP al host.
- Permita actualizar los servicios independientemente.

Variables mínimas requeridas en `docker-compose.yaml` para `smtp-api`:

- `SMTP_PUBLIC_BASE_URL` (por ejemplo `admin.fast-price.com` o `mail.hh-consultingservices.com`).
- `SMTP_API_TOKEN` (token Bearer del servicio, nunca hardcodeado).

Ejemplo de referencia para `smtp-api` (no es un Compose completo):

```yaml
services:
  smtp-api:
    environment:
      SMTP_PUBLIC_BASE_URL: ${SMTP_PUBLIC_BASE_URL:?Configure el dominio publico}
      SMTP_API_TOKEN: ${SMTP_API_TOKEN:?Configure el token}
      SMTP_HOST: ${SMTP_HOST:?Configure el host SMTP}
      SMTP_PORT: ${SMTP_PORT:?Configure el puerto SMTP}
      SMTP_SECURE: "${SMTP_SECURE:?Configure SMTP_SECURE}"
      SMTP_SENDER_DOMAIN: ${SMTP_SENDER_DOMAIN:?Configure el dominio de envio}
      SMTP_FROM_EMAIL: ${SMTP_FROM_EMAIL:?Configure el remitente}
      SMTP_FROM_NAME: ${SMTP_FROM_NAME:?Configure el nombre del remitente}
      SMTP_CONNECTION_TIMEOUT: ${SMTP_CONNECTION_TIMEOUT:?Configure el timeout de conexion}
      SMTP_GREETING_TIMEOUT: ${SMTP_GREETING_TIMEOUT:?Configure el timeout de saludo}
      SMTP_SOCKET_TIMEOUT: ${SMTP_SOCKET_TIMEOUT:?Configure el timeout del socket}
```

### Propuesta de `.env.example`

Incluir este archivo de ejemplo en el proyecto, sin credenciales reales:

```dotenv
# Solo hostname publico de la API, sin https:// ni /smtp.
SMTP_PUBLIC_BASE_URL=mail.example.com

# Obligatorio: generar un valor nuevo en .env; no usar un token de ejemplo.
SMTP_API_TOKEN=

# Conexion interna de la API al contenedor Postfix.
SMTP_HOST=smtp-server
SMTP_PORT=25
SMTP_SECURE=false
SMTP_CONNECTION_TIMEOUT=10000
SMTP_GREETING_TIMEOUT=10000
SMTP_SOCKET_TIMEOUT=30000

# Dominio de envio y remitente autorizado para este proyecto.
SMTP_SENDER_DOMAIN=example.com
SMTP_FROM_EMAIL=notificaciones@example.com
SMTP_FROM_NAME="Notificaciones"
```

Para cada despliegue, copiar `.env.example` a `.env`, ajustar los valores y generar un token de al menos 256 bits, por ejemplo con `openssl rand -hex 32`. Colocar el resultado en `SMTP_API_TOKEN` sin compartirlo ni registrarlo en logs. Excluir `.env` de Git y restringir sus permisos; el archivo `.env.example` sí puede versionarse.

El hostname público de la API puede ser distinto del dominio de envío. Configurar y verificar por separado el virtual host, certificado y DNS correspondientes en Nginx y en el proveedor DNS: definir la variable en Compose no modifica automáticamente esas configuraciones. Para usar un relay externo, configurar sus datos y credenciales de forma segura conforme a la modalidad elegida, sin incluir secretos en `.env.example`.

El Compose completo también deberá proporcionar a `smtp-server` la configuración de dominio y remitentes autorizados que necesite Postfix, además de la configuración segura de DKIM y, cuando corresponda, del relay.

El único puerto que deberá exponerse para la API será el necesario para la integración con Nginx, preferentemente mediante una red compartida o un puerto ligado a localhost.

No modificar ni recrear los contenedores existentes de Fast-Price.

## 12. Despliegue y compatibilidad

Antes de implementar:

1. Analizar el sistema operativo del servidor.
2. Inspeccionar los contenedores Docker existentes.
3. Analizar las redes Docker existentes.
4. Identificar cómo está configurado Nginx.
5. Revisar los certificados SSL.
6. Identificar los puertos ocupados.
7. Verificar los registros DNS del dominio.
8. Comprobar las restricciones SMTP de AWS.

No ejecutar operaciones destructivas.

No modificar:
- Aplicación Fast-Price.
- Backend existente.
- Frontend existente.
- Configuración de otros dominios.
- Contenedores ajenos al proyecto.

El despliegue deberá realizarse de manera aislada.

## 13. Pruebas requeridas

Crear pruebas automatizadas para:

- Autenticación correcta.
- Autenticación incorrecta.
- Envío individual.
- Envío mediante plantilla.
- Envío masivo.
- Adjuntos.
- Dirección inválida.
- SMTP no disponible.
- Reintentos.
- Rate limiting.
- Mensajes duplicados.
- Fallos de entrega.

Realizar una prueba real de envío hacia Gmail y Outlook.

Verificar:
- SPF PASS.
- DKIM PASS.
- DMARC PASS.
- Ausencia de errores de TLS.
- Ausencia de Open Relay.
- Correcto funcionamiento del reverse proxy.

## 14. Documentación

Generar un README.md completo que documente:

- Arquitectura.
- Requisitos.
- Instalación.
- Variables de entorno.
- Generación del token.
- Configuración SMTP.
- Configuración DNS.
- Configuración Nginx.
- Despliegue Docker.
- Pruebas.
- Monitoreo.
- Solución de problemas.
- Rotación de credenciales.

Incluir ejemplos de consumo desde:

- Node.js.
- Angular mediante backend intermediario.
- C# / .NET.
- Python.
- cURL.

## 15. Criterios de aceptación

El desarrollo se considerará terminado cuando:

1. Los dos contenedores estén funcionando.
2. La API esté disponible en `https://${SMTP_PUBLIC_BASE_URL}/smtp` según el dominio configurado en `docker-compose.yaml`.
3. La API requiera autenticación mediante token.
4. Postfix acepte conexiones exclusivamente desde la API autorizada.
5. Sea posible enviar correos reales.
6. Los correos tengan autenticación de dominio correctamente configurada.
7. Nginx continúe funcionando sin afectar los demás servicios.
8. Los logs permitan diagnosticar errores.
9. Las colas sobrevivan a reinicios de contenedores.
10. Exista documentación suficiente para administrar el servicio.

## 16. Instrucción final al agente de desarrollo

No te limites a generar ejemplos de código.

Analiza el entorno real, diseña la solución, genera todos los archivos necesarios, configura Docker Compose, prepara la integración Nginx y documenta los comandos de instalación y despliegue.

Prioriza seguridad, aislamiento de contenedores, mantenibilidad y compatibilidad con los servicios existentes de Fast-Price.

No inventes configuraciones del servidor. Cuando falte información crítica, identifica exactamente qué debes verificar antes de ejecutar cambios.

Implementa una solución funcional, no solamente una demostración conceptual.