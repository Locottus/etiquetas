# Continuidad del despliegue V2 en EC2

## Alcance acordado

- Mantener una EC2 para la API, una para cada frontend y la base RDS PostgreSQL existente.
- Preparar GitHub Actions con OIDC, artefactos en S3 privado y despliegue mediante SSM.
- Las migraciones son manuales; el despliegue debe bloquearse si hay pendientes.
- Conservar los workflows actuales de ECS y S3/CloudFront. No hacer push, migraciones ni
  despliegue de producción sin autorización específica.

## Avance en AWS

Cuenta `560615624400`, región `us-east-1`:

- Las tres instancias están asociadas al rol `FastPrice-EC2-SSM`, con
  `AmazonSSMManagedInstanceCore`. Se verificaron online en SSM.
- El bucket privado `fast-price-v2-deploy-560615624400-us-east-1` tiene bloqueo de acceso público,
  cifrado SSE-S3 y una política que deniega conexiones sin TLS.
- El rol de las EC2 tiene la política inline `FastPrice-V2-ReleaseRead`: `s3:GetObject` sobre
  `arn:aws:s3:::fast-price-v2-deploy-560615624400-us-east-1/releases/*`.
- Se creó el proveedor OIDC `token.actions.githubusercontent.com` con audiencia
  `sts.amazonaws.com`.
- Se creó `FastPrice-GitHub-V2-Deploy` con confianza limitada a
  `repo:Locottus/etiquetas:ref:refs/heads/main`. **Todavía no tiene permisos de despliegue**.
- AWS CLI v2 quedó instalado y verificado en las tres instancias. Después de la instalación, la
  API y ambos frontends respondieron HTTP 200.

Instancias:

| Servicio | ID |
| --- | --- |
| API | `i-0f884e35a19882167` |
| Admin | `i-0120d8aea8830d693` |
| Customer | `i-071b5b704ea59c9bb` |

## Estado de la API

El 08/12/2026 se activaron las notificaciones por SES y se desactivó SNS de
forma independiente. Tras el despliegue, el backend quedó saludable y readiness
público respondió `200`, con base `ok`. Se confirmó la recepción de un envío
directo desde el transporte SES del contenedor; la cola y la recuperación
funcional siguen pendientes de prueba. Configuración y alcance IAM en
[Notificaciones AWS](./NOTIFICACIONES_AWS.md).

La API fue recuperada: se aplicaron manualmente las migraciones 023 y 024 después de verificar
el respaldo y su restauración. El contenedor `esl-v2-backend` respondió healthy y
`https://api.fast-price.com/api/v2/ready` respondió `ready`, con base `ok`. La última imagen
se reconstruyó desde el checkout remoto `1ef15c2`. No modificar la ruta de API V1.
El backend local se dejó detenido para evitar dos grupos de workers contra la misma RDS.

El respaldo previo a las migraciones está en el equipo de trabajo:
`C:\Users\herli\AppData\Local\Temp\esl-v2-backups\esl_v2-2026-12-08T19-57-03-490Z.dump`.
Su SHA-256 es `2a2a14a77fa408a7704beef3d3991ad20b2c56cdd80510cfe4a81180fdec0e83`.

## Pipeline EC2 preparado localmente

El workflow manual `.github/workflows/v2-deploy-ec2.yml` prueba backend y frontends, compila
ambos portales y la imagen backend, publica artefactos identificados por commit y ejecución y
despliega en orden API, admin, customer mediante SSM. Solo acepta `main`. No aplica migraciones:
ejecuta `db:assert-current` en el contenedor candidato antes de reemplazar la API. El comando
compara nombres y checksums de las migraciones con el historial y falla si no coinciden.
Se comprobó que los servicios SSM instalados por snap estaban activos en las tres instancias.

La API se reemplaza sin mantener dos servidores de aplicación con workers activos. Si falla el
arranque o readiness, se intenta restaurar la imagen y Compose anteriores y se comprueba readiness.
El Compose de cada release se distribuye con el artefacto; `.env` y el certificado permanecen en
la instancia. Las páginas se publican mediante enlaces a releases locales y se restauran si falla
la comparación del HTML servido por HTTPS o la comprobación del proxy a `/api/v2/ready`. El primer despliegue conserva el antiguo
directorio `/var/www/html` bajo `/var/www/fast-price-v2`. Los artefactos se verifican por SHA-256.
El workflow detiene el despliegue en el primer fallo: si un frontend falla, **no** revierte
automáticamente servicios ya desplegados. El rollback de aplicación nunca revierte la base.
Las versiones deben ser compatibles entre sí durante el despliegue secuencial.

Las pruebas de los scripts usan Docker aislado y simulan AWS, Docker y HTTP; no sustituyen una
prueba real de SSM, IAM o del despliegue. Los archivos locales aún no habilitan un pipeline
operativo en GitHub ni modifican AWS.
El backend usa `npm ci --install-links` en CI: con enlaces simbólicos, Node en Linux resuelve
el SDK desde su ubicación original y no encuentra sus dependencias instaladas en la aplicación.

### Política propuesta para GitHub Actions

Propuesta para una política inline del rol `FastPrice-GitHub-V2-Deploy`; **no aplicada**.
El usuario autorizó crear esta política. El borrador en la consola quedó incompleto: la última
revisión mostraba solo S3 y no se creó la política. Para continuar, sustituir el contenido del
editor JSON por el bloque completo siguiente y revisar S3 y SSM antes de crearla.
Permite subir releases al bucket específico y ejecutar comandos como root en las tres
instancias mediante `AWS-RunShellScript`. Las consultas SSM requieren `Resource: "*"`,
según la referencia de autorización de AWS. La confianza OIDC ya limita el rol a `main`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "UploadReleases",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:AbortMultipartUpload"],
      "Resource": "arn:aws:s3:::fast-price-v2-deploy-560615624400-us-east-1/releases/*"
    },
    {
      "Sid": "SendDeploymentCommands",
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": [
        "arn:aws:ssm:us-east-1::document/AWS-RunShellScript",
        "arn:aws:ec2:us-east-1:560615624400:instance/i-0f884e35a19882167",
        "arn:aws:ec2:us-east-1:560615624400:instance/i-0120d8aea8830d693",
        "arn:aws:ec2:us-east-1:560615624400:instance/i-071b5b704ea59c9bb"
      ]
    },
    {
      "Sid": "ReadCommandStatus",
      "Effect": "Allow",
      "Action": ["ssm:ListCommandInvocations", "ssm:GetCommandInvocation"],
      "Resource": "*"
    }
  ]
}
```

La política debe revisarse con IAM Access Analyzer y probarse tras su autorización.
No concede permisos SES/SNS ni permisos IAM. `SendCommand` permite comandos arbitrarios,
no solo los scripts del pipeline; la protección de `main` y el control sobre quién modifica
workflows son esenciales. Referencia: [acciones y recursos de SSM](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awssystemsmanager.html).

## Pendiente antes de habilitar o ejecutar

- [ ] Aprobar y configurar permisos del rol `FastPrice-GitHub-V2-Deploy`: `s3:PutObject` limitado
  al prefijo `releases/*` del bucket privado, `ssm:SendCommand` para el documento
  `AWS-RunShellScript` y las tres instancias indicadas, más `ssm:ListCommandInvocations` y
  `ssm:GetCommandInvocation` para seguimiento. Verificar el alcance soportado por cada acción;
  las acciones de consulta pueden requerir recurso `*`. `SendCommand` permite ejecución
  privilegiada: revisar específicamente el alcance y quién puede ejecutar el workflow.
- [ ] Configurar en GitHub las variables `V2_EC2_DEPLOY_BUCKET` con el bucket indicado arriba y
  `V2_EC2_DEPLOY_ROLE_ARN` con `arn:aws:iam::560615624400:role/FastPrice-GitHub-V2-Deploy`.
  La confianza OIDC actual exige el subject de la rama `main`; asociar un GitHub Environment
  cambia ese subject y requiere ajustar la confianza antes de usarlo.
- [ ] Autorizar por separado el push y la primera ejecución de producción. Revisar antes el
  workflow ECS existente, que se dispara en `main` y puede aplicar migraciones automáticamente.
  Los workflows ECS y S3/CloudFront se mantienen sin cambios.
- [ ] Antes de ejecutar, verificar espacio para imagen, descarga y versiones anteriores; en la
  última lectura la API tenía aproximadamente 4 GB libres. Verificar SSM, backup restaurable,
  permisos, configuración, salud, compatibilidad de versiones y plan de recuperación manual.
  No eliminar imágenes ni releases necesarios para rollback sin comprobar su uso.
- [ ] Ejecutar una prueba real controlada y comprobar los tres servicios, logs y rollback.
- [ ] Completar por separado SES/SNS: permisos mínimos para el backend, remitente definitivo y
  prueba de envío autorizada. Véase `NOTIFICACIONES_AWS.md`.

No sobrescribir el cambio de permisos remoto de `V2/start.sh`. No copiar secretos de `V2/.env` a
logs, documentación o artefactos. La API tiene espacio libre limitado; verificarlo nuevamente.
