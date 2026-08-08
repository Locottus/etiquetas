# Estado Actual y Siguientes Pasos

Fecha de actualizacion: 2026-08-08
Workspace: C:/angular/etiquetas

## 1. Estado actual resumido

El proyecto tiene backend Express + PostgreSQL con login funcional por email y password, y dos frontends en el workspace:

- frontend-customer
- frontend-administrator

Estado real hoy:

- La API de auth valida credenciales contra PostgreSQL.
- La clave ya se guarda con hash (bcrypt) en la tabla actual.
- Se emite JWT en login.
- El frontend-administrator ya exige usuario con es_administrador = true.
- El frontend-customer usa el mismo endpoint de login, sin exigir flag de administrador.
- Prisma ORM ya esta integrado con migraciones versionadas y ejecucion automatica al iniciar el contenedor backend.

## 2. Objetivo solicitado para continuar

Definir el login por email, mantener clave encriptada en BD y usar JWT para sesion, con el siguiente modelo de datos de usuarios:

- id (GUID)
- usuario
- clave
- tipo-usuario
- activo
- es-administrador (default false)
- fecha-creacion
- fecha-inicio
- fecha-expiracion

Y una tabla de tipo-usuario con:

- id (GUID)
- descripcion

## 3. Modelo SQL recomendado para PostgreSQL

Nota: en SQL se recomienda snake_case para evitar columnas con guion. Equivalencias:

- tipo-usuario -> tipo_usuario
- es-administrador -> es_administrador
- fecha-creacion -> fecha_creacion
- fecha-inicio -> fecha_inicio
- fecha-expiracion -> fecha_expiracion

DDL objetivo propuesto:

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS tipo_usuario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  descripcion VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario VARCHAR(255) NOT NULL UNIQUE, -- email para login
  clave VARCHAR(255) NOT NULL,          -- hash bcrypt (no texto plano)
  tipo_usuario UUID NOT NULL REFERENCES tipo_usuario(id),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  es_administrador BOOLEAN NOT NULL DEFAULT FALSE,
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_inicio TIMESTAMPTZ NULL,
  fecha_expiracion TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_usuarios_usuario ON usuarios(usuario);
CREATE INDEX IF NOT EXISTS idx_usuarios_tipo_usuario ON usuarios(tipo_usuario);
CREATE INDEX IF NOT EXISTS idx_usuarios_es_administrador ON usuarios(es_administrador);
```

## 4. Reglas de autenticacion y autorizacion objetivo

1. Login siempre por email (campo usuario).
2. La clave se valida con bcrypt.compare contra el hash almacenado.
3. JWT firmado con JWT_SECRET y expiracion controlada.
4. El payload JWT debe incluir al menos:
  - sub (id de usuario)
  - usuario (email)
  - tipo_usuario
  - es_administrador
5. Autorizacion por frontend:
  - frontend-administrator: solo entra si es_administrador = true.
  - frontend-customer: entra usuarios activos segun reglas de negocio definidas.
6. Validar vigencia temporal:
  - bloquear acceso si NOW() < fecha_inicio (cuando aplique)
  - bloquear acceso si NOW() > fecha_expiracion (cuando aplique)

## 5. Cambios completados en esta iteracion

1. Esquema de usuarios actualizado en PostgreSQL con tablas tipo_usuario y usuarios.
2. Login backend alineado a usuario/email + clave hash (bcrypt) + JWT.
3. Validaciones de acceso implementadas:
  - activo
  - fecha_inicio
  - fecha_expiracion
4. Claims JWT implementados:
  - sub
  - usuario
  - tipo_usuario
  - tipo_usuario_id
  - es_administrador
5. Frontend-administrator protegido con validacion de esAdministrador en login y guard.
6. Scripts SQL creados para PostgreSQL y SQL Server.
7. Prisma ORM integrado con migraciones versionadas y deploy automatico al iniciar contenedor.

## 6. Siguientes pasos reales (orden recomendado)

1. Separar servicios Docker para frontend-customer y frontend-administrator en docker-compose.yml (hoy existe un solo servicio frontend historico).
2. Incorporar pruebas automatizadas de auth:
  - login valido/invalido
  - bloqueo por activo = false
  - bloqueo por vigencia de fechas
  - bloqueo de no-admin en frontend-administrator
3. Iniciar fase RBAC formal (roles/permisos) sobre el esquema actual.
4. Migrar gradualmente la capa repository hacia Prisma Client (manteniendo comportamiento actual).
5. Crear siguientes migraciones del dominio ESL (stores, products, labels, assignments).

## 7. Comandos utiles para retomar

```powershell
Set-Location C:\angular\etiquetas
docker compose ps
docker compose up -d --build
docker compose logs -f backend
```

## 8. Scripts SQL creados

PostgreSQL (esquema actual del backend):

- backend/sql/postgresql/001_auth_schema.sql
- backend/sql/postgresql/002_auth_seed.sql

SQL Server (para crear las mismas tablas en otra base de datos):

- backend/sql/sqlserver/001_auth_schema.sql
- backend/sql/sqlserver/002_auth_seed.sql

Orden de ejecucion recomendado:

1. Ejecutar 001_auth_schema.sql
2. Reemplazar REPLACE_WITH_BCRYPT_HASH en el seed por un hash bcrypt real
3. Ejecutar 002_auth_seed.sql

## 9. Migraciones automaticas en contenedor (ORM)

Se integro Prisma ORM en backend con migraciones versionadas.

Archivos clave:

- backend/prisma/schema.prisma
- backend/prisma/migrations/
- backend/scripts/prisma-migrate-deploy.cjs

Comportamiento al levantar el backend en Docker:

- El contenedor ejecuta npm run db:migrate:deploy antes de iniciar la API.
- Si la base existe y no tenia baseline Prisma, el script marca la migracion inicial como aplicada y continua.
- En levantadas siguientes, solo aplica migraciones pendientes.

Como agregar una nueva migracion:

1. Editar backend/prisma/schema.prisma.
2. Crear migracion en desarrollo:
  - npm run db:migrate:dev -- --name nombre_del_cambio
3. Commit de la carpeta backend/prisma/migrations/*.
4. Al levantar nuevo contenedor, se aplicara automaticamente con db:migrate:deploy.

## 10. Punto de reentrada recomendado

1. Leer este archivo.
2. Validar estado de contenedores con docker compose ps.
3. Levantar infraestructura base:
  - docker compose up -d postgres backend
4. Verificar migraciones:
  - Set-Location C:\angular\etiquetas\backend
  - npm run db:migrate:status
5. Continuar por el bloque de Siguientes pasos reales.
