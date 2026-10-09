# Manual para levantar ESL CRM V2 en Windows

Esta guía arranca la V2 desde PowerShell. La API se ejecuta con Docker Compose y puede utilizar PostgreSQL local o AWS RDS. Los portales Angular se ejecutan por separado en modo desarrollo.

> V2 es independiente de V1. En modo local utiliza el volumen `fast-price-v2-data`; en RDS utiliza el esquema separado `esl_v2`. No copia usuarios ni datos de V1.

## 1. Requisitos

- Windows 10/11.
- Docker Desktop instalado y en ejecución, con Docker Compose disponible.
- Node.js 24 y npm para ejecutar los portales Angular y las herramientas de inicialización de RDS localmente. No se requiere Node.js en el host para iniciar la API en Docker.
- Acceso al repositorio y conexión a Internet la primera vez para descargar imágenes e instalar paquetes.

## 2. Configurar variables locales

Abre PowerShell y entra al directorio V2:

```powershell
Set-Location C:\angular\etiquetas\V2
```

Crea el archivo local de configuración a partir de la plantilla solo si todavía no existe. No sobrescribas una configuración existente:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

En `.env`, reemplaza todos los valores `replace-with-...` por valores locales fuertes:

- `V2_DB_PASSWORD`: contraseña alfanumérica larga para PostgreSQL.
- `V2_JWT_SECRET`: secreto aleatorio de al menos 48 caracteres.
- `V2_BOOTSTRAP_ADMIN_EMAIL` y `V2_BOOTSTRAP_ADMIN_PASSWORD`: cuenta inicial del administrador. La contraseña debe tener al menos 12 caracteres.
- `V2_DEMO_CUSTOMER_EMAIL` y `V2_DEMO_CUSTOMER_PASSWORD`: cuenta cliente requerida para utilizar el simulador local. La contraseña también debe tener al menos 12 caracteres.

El archivo `.env` está excluido de Git. No compartas ni publiques sus valores. Para el primer arranque, deja `V2_DEMO_MODE=true` si quieres probar los flujos simulados descritos abajo; usa `false` para arrancar sin rutas ni datos de demostración.

### 2.1. Usar AWS RDS en lugar de PostgreSQL local

La configuración local actual utiliza el host `fast-price.cixokaweuiik.us-east-1.rds.amazonaws.com`, puerto `5432`, base `postgres` y esquema `esl_v2`. Las credenciales permanecen únicamente en `.env`, no en este manual.

Para configurar otra instalación, agrega o actualiza estos valores en `.env`, junto con las credenciales reales de `V2_DB_USER` y `V2_DB_PASSWORD`:

```dotenv
COMPOSE_FILE=docker-compose.rds.yml
V2_DB_HOST=fast-price.cixokaweuiik.us-east-1.rds.amazonaws.com
V2_DB_PORT=5432
V2_DB_NAME=postgres
V2_DB_SCHEMA=esl_v2
V2_DB_SSL_MODE=verify-full
V2_DB_SSL_CA=infrastructure/db/certs/global-bundle.pem
V2_DEMO_MODE=false
PORT=5002
```

Descarga el certificado oficial de AWS desde PowerShell, dentro de `V2`:

```powershell
New-Item -ItemType Directory -Path .\infrastructure\db\certs -Force | Out-Null
Invoke-WebRequest -UseBasicParsing -Uri https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -OutFile .\infrastructure\db\certs\global-bundle.pem
```

El certificado se mantiene fuera de Git y se monta en el contenedor en modo de solo lectura. La conexión verifica tanto la cadena de confianza como el nombre del servidor; no desactives esta validación. El equipo y Docker deben poder alcanzar el RDS en el puerto `5432`; las reglas de red de AWS deben permitir ese acceso de forma restringida.

Prueba la conexión sin modificar datos:

```powershell
Set-Location C:\angular\etiquetas\V2\apps\backend-v2
npm ci --install-links
npm run db:check
```

El resultado debe indicar `database: postgres` y `tls: true`. Antes de crear el esquema, `schema` puede aparecer como `null`.

**Solo en una instalación nueva**, inicializa el esquema y vuelve a comprobarlo:

```powershell
npm run db:init
npm run db:check
```

La inicialización es transaccional y no inserta datos demo. Se niega a modificar un esquema que ya contiene objetos: no la repitas para actualizar una instalación. El baseline actual ya incluye los cambios de las migraciones 002 y 003; la herramienta agrega también las tablas de auditoría de la migración 004. No ejecutes todas las migraciones antiguas sobre el baseline.

Regresa a `V2` para continuar:

```powershell
Set-Location C:\angular\etiquetas\V2
```

## 3. Iniciar API y base de datos

Desde `C:\angular\etiquetas\V2`:

```powershell
docker compose up --build -d
docker compose ps
```

Con `COMPOSE_FILE=docker-compose.rds.yml`, estos comandos inician solamente la API contra RDS; el esquema debe estar inicializado antes. La API crea idempotentemente la cuenta administradora configurada. No se crea un cliente demo.

Sin `COMPOSE_FILE` y sin la configuración de RDS, el Compose original crea PostgreSQL local con el esquema inicial V2 y registra el proveedor ZKONG. La API espera a que esa base de datos esté lista y crea la cuenta administradora.

Cuando `V2_DEMO_MODE=true`, la API también prepara los datos del simulador multi-proveedor y la cuenta cliente configurada. Este modo es exclusivamente local: no lo habilites en producción. El backend y PostgreSQL se enlazan a `127.0.0.1`, no a todas las interfaces de red.

El Compose de RDS fuerza `V2_DEMO_MODE=false`. Un contenedor PostgreSQL local de un arranque anterior puede seguir funcionando, pero la API ya no lo utiliza. No borres ese contenedor ni su volumen para cambiar a RDS.

Revisa los logs si algún contenedor no queda en estado saludable:

```powershell
docker compose logs --tail 100
docker compose logs --follow backend
```

Para dejar de seguir los logs, presiona `Ctrl+C`; esto no detiene los contenedores.

## 4. Comprobar API y base de datos

En PowerShell:

```powershell
Invoke-RestMethod http://localhost:5002/api/v2/health
Invoke-RestMethod http://localhost:5002/api/v2/ready
```

La primera petición debe devolver `status: ok`; la segunda, `status: ready` y `database: ok`. La API escucha en `http://localhost:5002`.

## 5. Iniciar los portales web

Abre una ventana de PowerShell por cada portal. Ambos usan un proxy `/api` hacia la API en `localhost:5002`.

**Portal de administración** (`http://localhost:4202`):

```powershell
Set-Location C:\angular\etiquetas\V2\apps\frontend-administrator-v2
npm ci
npm start
```

Inicia sesión con `V2_BOOTSTRAP_ADMIN_EMAIL` y `V2_BOOTSTRAP_ADMIN_PASSWORD` de `V2\.env`.

**Portal de clientes** (`http://localhost:4203`):

```powershell
Set-Location C:\angular\etiquetas\V2\apps\frontend-customer-v2
npm ci
npm start
```

Para probar el portal de clientes con datos de demostración, inicia sesión con `V2_DEMO_CUSTOMER_EMAIL` y `V2_DEMO_CUSTOMER_PASSWORD`. El simulador requiere `V2_DEMO_MODE=true` y el modo PostgreSQL local. En el modo RDS sin demo no se crea esa cuenta ni se habilitan las rutas de inventario simuladas.

Mantén abiertas las ventanas mientras uses los portales. Para cerrar un servidor Angular, presiona `Ctrl+C` en su ventana.

## 6. Detener y volver a iniciar

Desde `C:\angular\etiquetas\V2`, detén API y base de datos:

```powershell
docker compose down
```

En modo local esto conserva el volumen de PostgreSQL y sus datos. En modo RDS solo detiene la API; no detiene ni elimina la base remota. Para volver a iniciar:

```powershell
docker compose up --build -d
```

Si editas `.env`, reinicia los contenedores para que reciban la configuración nueva:

```powershell
docker compose up --build -d
```

Cambiar la contraseña de bootstrap en `.env` no cambia la contraseña de un usuario que ya existe: el bootstrap no sobrescribe cuentas existentes.

## 7. Problemas comunes

- **Docker no conecta o no encuentra el daemon:** inicia Docker Desktop y espera a que indique que está en ejecución.
- **Falla por variable no configurada:** confirma que `.env` existe dentro de `V2` y que reemplazaste los valores `replace-with-...`.
- **El contenedor de PostgreSQL ya existía:** los scripts montados en `/docker-entrypoint-initdb.d` solo se ejecutan cuando se inicializa un volumen nuevo. Reiniciar los contenedores no vuelve a ejecutar el esquema inicial.
- **El backend no está listo:** consulta `docker compose logs --tail 100 backend` y `docker compose logs --tail 100 database`; verifica que no haya otro servicio usando el puerto `5433` o `5002`.
- **El frontend no puede acceder a `/api`:** asegúrate de que el backend esté listo en el puerto `5002`; los servidores Angular usan ese destino en `proxy.conf.json`.
- **RDS devuelve un timeout:** verifica conectividad, VPN, rutas y reglas de acceso al puerto `5432`; no abras la base indiscriminadamente a Internet.
- **RDS devuelve un error de certificado:** confirma que descargaste el bundle oficial y que `V2_DB_SSL_CA` apunta al archivo correcto. No uses `rejectUnauthorized=false`.
- **RDS devuelve `relation ... does not exist`:** verifica `V2_DB_SCHEMA=esl_v2` y que el esquema tenga la instalación inicial o las migraciones necesarias. `db:check` prueba conectividad, no la integridad de todas las tablas.
- **La cuenta no puede iniciar sesión:** confirma que estás usando las variables correctas del rol (administrador o cliente). La cuenta de cliente solo se crea con `V2_DEMO_MODE=true`. En una base existente, cambiar una contraseña en `.env` no modifica la cuenta ya creada.
- **Se intenta actualizar una base V2 existente:** Compose no aplica automáticamente los SQL de `infrastructure/db/migrations`. Revisa las migraciones pendientes y el README del backend antes de aplicarlas; en particular, la migración `004_platform_admin_customer_access_audit.sql` requiere que `003_add_v2_authentication.sql` ya se haya aplicado.

## 8. Alcance actual

El portal administrador incluye **Usuarios**: crear cuentas, restablecer contraseñas de usuarios y cambiar la propia validando la contraseña actual. Para crear un cliente debe existir una empresa activa. Las contraseñas requieren 12 caracteres como mínimo y 72 bytes UTF-8 como máximo; su cambio invalida las sesiones anteriores. En instalaciones V2 existentes, aplica la migración `005_user_password_sessions.sql` antes de desplegar esta versión; en el RDS configurado ya se aplicó. No cambies `.env` para restablecer una cuenta existente.

Algunas pantallas aún presentan estados vacíos mientras las APIs correspondientes se completan. Los flujos de catálogo e inventario multi-proveedor disponibles en los portales dependen del simulador local y de `V2_DEMO_MODE=true`. No uses cuentas, datos ni secretos de V1 para configurar V2.
