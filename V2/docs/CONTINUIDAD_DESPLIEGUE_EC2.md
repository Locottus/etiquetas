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

El usuario autorizó detener la API actual. Se detuvo únicamente el contenedor `esl-v2-backend`:
se verificó `running=false`, estado `exited` y ausencia de respuesta en el puerto local 5002. Los
contenedores Prometheus y Alertmanager seguían activos. La API V2 queda fuera de servicio.
Verificar nuevamente el estado al retomar y no modificar la ruta de API V1.

## Cambios locales

Se agregó `npm run db:assert-current` al backend. Compara los archivos de migración 011 en adelante
con el historial de la base y bloquea si faltan, están pendientes o cambió su checksum. Es de solo
lectura y no aplica migraciones. Las pruebas enfocadas de este control y la configuración de base
pasaron: 11 pruebas. Los cambios permanecen locales, sin commit ni push.

El migrador manual existente enumera explícitamente 011–022: debe actualizarse el procedimiento
antes de aplicar migraciones nuevas. Los workers corren dentro del proceso API, por lo que no se
deben ejecutar dos versiones simultáneamente.

## Pendiente para la próxima sesión

- [ ] Verificar el estado real de `esl-v2-backend`, SSM y los servicios. La API V2 fue detenida
  intencionalmente; acordar con el usuario cuándo volver a ponerla en servicio.
- [ ] Completar y verificar los permisos del rol GitHub: acceso S3 acotado al bucket de releases,
  `ssm:SendCommand` limitado a `AWS-RunShellScript` y las tres instancias, y consulta de comandos.
  `SendCommand` permite ejecución privilegiada en las máquinas autorizadas.
- [ ] Crear y probar el pipeline para EC2: pruebas del backend, compilación de ambos frontends en
  GitHub, publicación de artefactos en S3 privado y ejecución mediante SSM. El frontend admin
  dispone de `npm run build:ec2`; el customer dispone de `npm run build`.
- [ ] Integrar `db:assert-current` antes de reemplazar la API y validar también su funcionamiento
  contra una base de pruebas. Adaptar el procedimiento de migraciones manuales para futuras
  migraciones; no aplicarlas automáticamente.
- [ ] Definir y probar el reemplazo y rollback del backend sin ejecutar dos instancias con workers,
  y la publicación y rollback seguros de los archivos estáticos. Verificar espacio disponible,
  healthchecks, logs y preservación de la configuración y los secretos existentes.
- [ ] Verificar acceso administrativo real a GitHub y obtener aprobación para la configuración
  concreta de variables y secretos. Solicitar aprobación separada para hacer push y desplegar.
- [ ] Revisar el estado de los workflows existentes antes de cualquier push: el de ECS se dispara
  en `main` y puede aplicar migraciones automáticamente. Conservar ambos workflows existentes.
- [ ] Antes de producción, comprobar backup y su restauración, readiness y rollback; acordar el
  orden de despliegue y validar API y frontends tras el cambio. El rollback de la aplicación no
  revierte la base de datos.

No sobrescribir el cambio de permisos remoto de `V2/start.sh`. No copiar secretos de `V2/.env` a
logs, documentación o artefactos. La API tiene espacio libre limitado; verificarlo nuevamente.
