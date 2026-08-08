# Plan Fase 1 - Bootstrap Proyecto Nuevo ESL

Fecha: 2026-08-08
Objetivo: iniciar proyecto nuevo en esta carpeta con base tecnica segura y mantenible.

## 1. Estructura

- `frontend/` (Angular)
- `backend/` (Node.js)
- `docs/` (arquitectura, API, seguridad, AWS, DB, Docker)

## 2. Frontend (inicial)

- Crear app Angular con routing y estilos base corporativos ESL.
- Definir layout shell: sidebar + topbar + breadcrumbs.
- Definir modulos/rutas iniciales: dashboard, labels, products, stores, users, files, audit, config.
- Implementar core:
  - auth service
  - auth guard
  - permissions guard
  - auth interceptor
  - error handler visual (toast/snackbar)

## 3. Backend (inicial)

- Crear API Express con estructura:
  - `src/modules/*`
  - `src/shared/*`
  - `src/config/*`
- Implementar baseline:
  - health endpoint
  - auth module
  - users/roles/permissions module
  - middleware de seguridad y request id
  - error handler centralizado
  - logger estructurado

## 4. Datos y AWS

- Definir migraciones iniciales PostgreSQL para RBAC + dominio ESL base.
- Definir interfaz de repositorios para entidades principales.
- Definir módulo de archivos S3 con subida segura y presigned URLs.

## 5. Calidad

- Configurar lint/format para frontend y backend.
- Configurar test unitario mínimo para auth y permisos.
- Crear `.env.example` frontend/backend sin secretos.

## 6. Entregables de salida fase 1

- Proyecto inicial compila.
- API levanta con endpoint health.
- Login y protección de rutas base funcionando.
- Estructura de dominio ESL lista para desarrollo de Fase 2.

## 7. Estado de ejecucion del bloque de auth

Completado:

1. Modelo de usuarios aplicado en PostgreSQL (tipo_usuario + usuarios).
2. Login con email/usuario, bcrypt y JWT.
3. Validacion de activo y ventana de vigencia (fecha_inicio/fecha_expiracion).
4. Restriccion de acceso en frontend-administrator para es_administrador = true.
5. Scripts SQL equivalentes para SQL Server listos para otra base de datos.
6. Prisma ORM integrado con migraciones versionadas.
7. Arranque de contenedor backend con migraciones automaticas (db:migrate:deploy).

Pendiente inmediato:

1. Separar y estabilizar servicios de frontend en docker-compose segun frontend-customer y frontend-administrator.
2. Crear pruebas automatizadas de auth y autorizacion para ambos frontends.
3. Iniciar RBAC formal (roles/permisos) y extender migraciones del dominio ESL.
4. Migrar progresivamente repository hacia Prisma Client para unificar capa de datos.
