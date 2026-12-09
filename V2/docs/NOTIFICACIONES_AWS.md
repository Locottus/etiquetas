# Notificaciones de Fast Price V2 con AWS

## Arquitectura

SNS y SES cubren necesidades distintas:

```text
Evento de negocio
  -> NotificationService
     -> PostgreSQL: cola cifrada esl_email_jobs + metadatos de auditoría
        -> worker de correo -> SES (transaccional, personalizado por destinatario)
     -> SNS (solo eventos operativos sanitizados al Topic configurado)
```

SNS no se usa para recuperación de contraseña: el mensaje de un Topic se distribuye
a todos sus suscriptores y no es apropiado para enlaces privados por usuario. El
servicio conserva el transporte SendGrid existente como alternativa seleccionable;
las plantillas y la selección multiempresa permanecen en `NotificationService`.
Los suscriptores del Topic reciben avisos operativos globales y sanitizados sobre
usuarios, cambios/solicitudes de contraseña, bloqueos por límite de acceso,
fallos de entrega de correo, fallos definitivos de operaciones de proveedor y
estados de aprovisionamiento. Los intentos excedidos de login se agrupan a un
aviso por tipo cada 15 minutos por proceso para evitar inundar el Topic. Nunca reciben
contraseñas, enlaces de recuperación, correos, direcciones IP ni contenido de
mensajes. Como el Topic distribuye a todos sus suscriptores, no se envían allí
detalles de empresa o destinatario; SES conserva la entrega privada.

El mensaje SNS contiene únicamente `source`, `eventId`, `type`, `occurredAt` y,
cuando corresponda, un ID de operación, estado, cantidades y código de error
validado. Para nuevos eventos, usar `NotificationService.notify()` o
`publishOperational()`; no llamar al SDK SNS desde módulos funcionales.

El envío SES/SNS utiliza AWS SDK v3 y la cadena estándar de credenciales del SDK
(por ejemplo, IAM Role en AWS o perfil/credenciales temporales localmente). No se
requieren claves de acceso en el código ni en archivos versionados.

## Estado de producción (08/12/2026)

El backend de API V2 fue recreado y quedó saludable; el readiness público
respondió `200` con `database: ok`. La configuración activa es:

```env
AWS_NOTIFICATION_ENABLED=true
AWS_SNS_ENABLED=false
V2_EMAIL_ENABLED=true
V2_EMAIL_PROVIDER=ses
V2_EMAIL_FROM=no-reply@fast-price.com
AWS_REGION=us-east-1
V2_CUSTOMER_URL=https://www.fast-price.com/
V2_ADMIN_URL=https://admin.fast-price.com/
```

El rol `FastPrice-EC2-SSM` tiene la política inline
`FastPriceSesSendEmailNoReply`: permite `ses:SendEmail` solo para la identidad
`fast-price.com` de `us-east-1` y el remitente indicado. El rol también es
utilizado por instancias frontend; evaluar un rol exclusivo para la API.
SNS no está configurado ni habilitado para estas notificaciones.

Un mensaje autorizado se envió directamente desde el contenedor usando el
transporte SES del backend y el destinatario confirmó su recepción. Esa prueba
no recorrió la cola, las plantillas ni la recuperación de contraseña. El portal
cliente implementa recuperación; el portal administrador aún no tiene pantalla
propia. Falta validar el flujo completo con una cuenta autorizada.

## Estado de AWS

La consola de la cuenta confirmada por el usuario muestra en `us-east-1` un Topic
Standard existente, `fast-price-notifications`, con una suscripción de correo
confirmada. Su ARN es:

```text
arn:aws:sns:us-east-1:560615624400:fast-price-notifications
```

No coincide con el nombre solicitado `fast-price-v2-notifications`. Reutilizarlo
implica que sus suscriptores actuales también recibirán las publicaciones de V2.
No se crearon Topics ni suscripciones, no se cambió una política de SNS y no se
publicó ningún mensaje. La CLI local devolvió `InvalidClientTokenId` y las
variables de entorno locales corresponden a otra cuenta; no se deben usar para
acceder a esta cuenta. Configure `AWS_SNS_TOPIC_ARN` con el ARN autorizado en el
entorno de ejecución y proporcione credenciales de esta cuenta mediante un rol o
perfil apropiado. El backend valida Topics SNS de `us-east-1`.

El 8 de diciembre de 2026 la consola SES de esta cuenta en `us-east-1` mostró
acceso de producción concedido: el límite era de 50.000 correos por 24 horas y
14 correos por segundo. Las identidades `fast-price.com` y
`juanpablo@aldananegocios.com` figuraban como verificadas. Ya no es necesario
verificar cada destinatario por la restricción de sandbox; el remitente debe
seguir usando una identidad autorizada. Las cuotas pueden cambiar.

## Configuración

Para desarrollo, configure en `V2/.env` (no versionar secretos):

```env
AWS_REGION=us-east-1
AWS_SNS_TOPIC_ARN=
AWS_NOTIFICATION_ENABLED=false
AWS_SNS_ENABLED=false
V2_EMAIL_ENABLED=false
V2_EMAIL_PROVIDER=ses
V2_EMAIL_FROM=
V2_CUSTOMER_URL=http://localhost:4203
V2_SECRET_ENCRYPTION_KEY=
```

Habilite las notificaciones solo después de comprobar el remitente y los
permisos; si se utiliza SNS, compruebe también el Topic:

- `AWS_NOTIFICATION_ENABLED=true` habilita los eventos funcionales.
- `AWS_SNS_ENABLED=false` desactiva SNS sin desactivar las notificaciones por
  correo. Si se omite o está vacío, SNS conserva el valor de
  `AWS_NOTIFICATION_ENABLED` por compatibilidad.
- `V2_EMAIL_ENABLED=true` habilita la cola y el worker de correo.
- SNS puede operar sin correo personalizado habilitado; en ese modo se publican
  los eventos al Topic y se omite la cola SES/SendGrid.
- `V2_EMAIL_PROVIDER=ses` selecciona SES; `sendgrid` conserva el proveedor anterior.
- `V2_EMAIL_FROM` debe ser una identidad permitida/verificada en SES.
- `V2_CUSTOMER_URL` debe ser HTTPS fuera de localhost; se usa para los enlaces
  de recuperación.
- `V2_SECRET_ENCRYPTION_KEY` es la clave existente AES-256-GCM para la cola.

Tanto el Compose local como el de RDS pasan estas opciones al backend; no activan
el envío ni proporcionan credenciales AWS por sí solos. En EC2 utilice un rol
de instancia autorizado; para ejecución local se necesita un mecanismo de
credenciales temporales de esta cuenta disponible dentro del contenedor.

Para una configuración únicamente con SES, utilice los valores del estado de
producción anterior y conserve `AWS_SNS_ENABLED=false`. Para usar también SNS,
se requiere autorización adicional para el Topic, sus suscriptores y permisos:

```env
AWS_REGION=us-east-1
AWS_SNS_TOPIC_ARN=arn:aws:sns:us-east-1:560615624400:fast-price-notifications
AWS_NOTIFICATION_ENABLED=true
AWS_SNS_ENABLED=true
V2_EMAIL_ENABLED=true
V2_EMAIL_PROVIDER=ses
V2_EMAIL_FROM=remitente@fast-price.com
V2_CUSTOMER_URL=https://portal-del-cliente.example
```

Este ejemplo con SNS es una guía, no la configuración activa. Habilitar SNS
publicará eventos operativos al Topic y a sus suscriptores actuales. Antes de
activar la cola, compruebe el acceso del
contenedor a las credenciales de la cuenta correcta, las migraciones 023 y 024,
el remitente y la URL real. Un dominio verificado permite usar direcciones de
ese dominio como remitente; elija una dirección apropiada y confirme que el
buzón o la dirección de respuesta son operativos si se esperan respuestas.
La sesión de la consola no proporciona credenciales al backend.

En producción, limite `ses:SendEmail` a la identidad y remitente necesarios.
Si se habilita SNS, otorgue `sns:Publish` únicamente sobre el Topic autorizado.
No otorgue permisos para crear Topics, suscripciones o modificar políticas.
Verifique las asociaciones del rol y evite ampliar permisos a otras instancias.
Los cambios IAM y los despliegues requieren autorización específica.

## Migraciones y eventos

Las migraciones `023_notifications.sql` y `024_password_recovery.sql` agregan las
preferencias, metadatos de auditoría y tokens de recuperación. Para un entorno
existente, haga respaldo y aplique el flujo aprobado del proyecto:

```powershell
Set-Location V2/apps/backend-v2
npm run db:migrate
```

Los envíos personalizados pasan por la cola cifrada `esl_email_jobs`; su auditoría
conserva evento, empresa, usuario, proveedor, estado e ID de mensaje, pero no el
contenido sensible. La aceptación del proveedor se registra como `accepted`; no
demuestra entrega en el buzón. Los tokens de recuperación se guardan como SHA-256,
son de un solo uso, vencen a los 30 minutos y no se escriben en logs. La respuesta
de solicitud no revela si existe la cuenta; además hay límites por IP y por usuario.

El código puede publicar en SNS eventos de creación de usuarios, solicitud/cambio de
contraseña, activación/desactivación de cuenta, límites de acceso, fallos de entrega
de correo, fallos terminales de operaciones de proveedor y el inicio/resultado de
importaciones asíncronas de productos. La
plantilla administrativa y los tipos de aprovisionamiento dejan extensión para
nuevos eventos; la emisión desde cada operación de etiquetas, cambio de correo,
fallos de dispositivo/proveedor y un historial consultable en el portal todavía
requiere integración específica. Las preferencias actuales permiten
desactivar avisos informativos; los avisos de seguridad no se suprimen.

## Pruebas y estado de validación

Pruebas locales disponibles:

```powershell
Set-Location V2/apps/backend-v2
npm test
Set-Location ../frontend-customer-v2
npm test
npm run build
```

La suite del backend pasó (173 pruebas; 3 pruebas PostgreSQL omitidas porque
`V2_TEST_DATABASE_URL` no estaba configurada). La suite del portal de cliente
pasó (55 pruebas) y el build de producción pasó. La configuración de Docker
Compose también se validó.

Se verificaron mediante la consola el Topic y una suscripción confirmada, el
acceso de producción a SES y las identidades indicadas. El envío directo mediante
el transporte SES y su recepción fueron confirmados el 08/12/2026. La cola y
una recuperación real de contraseña aún no se han validado; no se publicó en
SNS ni se creó una suscripción de prueba. En producción, distinguir
entre HTTP aceptado por SES/SNS, estado de entrega del proveedor y recepción
confirmada por el destinatario; esta aplicación no tiene webhooks de entrega.
Los transportes simulados/pruebas unitarias no sustituyen esos pasos.

## Costos y servicios de correo existentes

El costo depende de región, volumen, tamaño del mensaje y destinatarios. SES
Outbound publica una tarifa base de USD 0.10 por cada 1,000 correos y USD 0.12/GB
de datos adjuntos; por ejemplo, 100,000 correos sin adjuntos serían
aproximadamente USD 10.00 antes de impuestos y cargos opcionales. SNS cobra por
solicitudes/publicaciones y entregas; cada bloque de 64 KiB puede contarse como
unidad y el costo depende del protocolo/destino. Verifique la tarifa vigente y el
nivel gratuito en las páginas oficiales antes de estimar el costo real:

- [Precios de Amazon SES](https://aws.amazon.com/ses/pricing/)
- [Precios de Amazon SNS](https://aws.amazon.com/sns/pricing/)

Se conserva SendGrid porque la API y la cola cifrada existentes se reutilizan,
y el proveedor puede seleccionarse sin cambiar los módulos funcionales. El
servicio SMTP/Postfix separado en `V2/smtp` no se eliminó ni se conectó a estas
notificaciones: no hay evidencia de que sea seguro retirarlo sin afectar otros
consumidores. La decisión actual es no quitar referencias a proveedores previos;
su retiro requiere confirmar que no quedan integraciones o despliegues dependientes.
