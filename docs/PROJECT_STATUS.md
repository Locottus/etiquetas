# PROJECT_STATUS

Fecha: 2026-08-11
Workspace: C:/angular/etiquetas

## 1. Stack actual

- Backend: Node.js + Express 5 + PostgreSQL + Prisma migrations
- Frontends: Angular 21 (administrator y customer)
- Auth: JWT + bcrypt
- Infra local: Docker Compose
- Integracion ZKONG actual: script Python aislado (`encriptar/encrypt.py`)

## 2. Arquitectura actual resumida

- Frontends consumen API propia (`/api/v1`)
- Backend expone modulos: health, auth, empresas
- Base de datos con tablas base multi-tenant iniciales: empresa, usuarios, tipo_usuario

Topologia objetivo confirmada para siguientes fases:
- Backend en contenedor Docker ejecutado en EC2 con Docker instalado y publicado por Nginx reverse proxy
- Frontend administrator en EC2 + Nginx
- Frontend customer en EC2 + Nginx
- PostgreSQL en RDS

## 3. Carpeta y modulos relevantes

- `backend/src/modules/auth`
- `backend/src/modules/empresas`
- `backend/src/modules/health`
- `frontend-administrator/src/app`
- `frontend-customer/src/app`
- `encriptar/encrypt.py`

## 4. Base de datos

### Tablas confirmadas
- `empresa`
- `usuarios`
- `tipo_usuario`

### Relacion empresas-usuarios
- `usuarios.empresa -> empresa.id`

### Migraciones detectadas
- `20260808173000_init_auth_schema`
- `20260809003627_add_empresa`

## 5. Autenticacion y roles actuales

- Login por email/password
- Password hash con bcrypt
- JWT emitido por backend
- Portal administrador requiere `esAdministrador=true`
- Portal customer requiere usuario autenticado

## 6. Integracion ZKONG existente

Implementado en Python:
- GET public key `/zk/user/getErpPublicKey`
- RSA encrypt password
- POST login `/zk/user/login`

Aun no existe adapter Node.js formal de proveedor.

## 7. Variables de entorno y riesgos

- Se detecta necesidad de hardening por secretos embebidos en configuraciones operativas.
- Debe priorizarse secret management y retiro de credenciales hardcodeadas.

## 8. Tests

- Cobertura actual minima (ejemplo: creacion de usuario).
- Faltan pruebas de authn/authz/tenant isolation.

## 9. Gaps principales

1. Tenant isolation completo para nuevos modulos ESL.
2. RBAC formal server-side.
3. Capa provider-agnostic + adapter ZKONG.
4. Entidades de dominio ESL (locations, devices, products, bindings, operations).
5. Cola/worker para operaciones asincronas.
6. Auditoria formal y observabilidad extendida.

## 10. Plan operativo recomendado

Seguir el baseline detallado en:
- `docs/ESL_PROJECT_BASELINE_2026-08-11.md`

Ese documento define:
- ajuste de requerimiento a estado real
- alcance DOCUMENTADO/NOT_DOCUMENTED de ZKONG API 3.2
- roadmap incremental por fases
- modelo de datos incremental y contratos API sugeridos
- criterios de Definition of Done
- arquitectura y controles de seguridad para Docker backend + Nginx en EC2
