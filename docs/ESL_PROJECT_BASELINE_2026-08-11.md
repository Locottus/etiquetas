# ESL Platform Baseline 2026-08-11

## 1) Objetivo de este documento

Este documento reemplaza operativamente el enfoque "ideal" del requerimiento original por un plan realista, incremental y ejecutable sobre el estado actual del repositorio.

No reinicia el proyecto. Aprovecha lo que ya existe y define como avanzar por fases con control de riesgos.

---

## 2) Fuentes analizadas

- Requerimiento original: `ESL_PLATFORM_COPILOT_REQUIREMENTS.md`
- Referencia proveedor: `Zkong Api 3.2.pdf` (convertido a texto interno para analisis)
- Estado y plan previo:
  - `docs/DIAGNOSTICO_INICIAL_ESL.md`
  - `docs/ESTADO_ACTUAL_Y_SIGUIENTES_PASOS.md`
  - `docs/PLAN_FASE_1_BOOTSTRAP_ESL.md`
- Backend:
  - `backend/src/**`
  - `backend/prisma/schema.prisma`
  - `backend/prisma/migrations/**`
  - `backend/sql/postgresql/**`
- Frontends:
  - `frontend-administrator/src/app/**`
  - `frontend-customer/src/app/**`
- Integracion criptografica actual:
  - `encriptar/encrypt.py`

---

## 3) Estado real actual del proyecto

### 3.1 Estructura principal existente

- `backend` API Express 5, JWT, PostgreSQL, Prisma habilitado para migraciones
- `frontend-administrator` Angular 21 standalone
- `frontend-customer` Angular 21 standalone
- `encriptar` script Python para autenticacion ZKONG
- `docker-compose.yml` con servicios backend + 2 frontends

### 3.2 Backend (implementado)

- Seguridad base ya activa:
  - `helmet`
  - `cors`
  - `express-rate-limit`
  - request id middleware
  - manejador global de errores
- Endpoints reales actuales (`/api/v1`):
  - `GET /health`
  - `POST /auth/login`
  - `GET /auth/users`
  - `POST /auth/users`
  - `PATCH /auth/users/:id`
  - `PATCH /auth/users/:id/password`
  - `GET /auth/tipo-usuarios`
  - `GET /empresas`
  - `GET /empresas/:id`
  - `POST /empresas`
  - `PATCH /empresas/:id`
- Autenticacion:
  - login por email/password
  - password hash con bcrypt
  - JWT con claims de usuario y rol base
- Multi-tenant inicial:
  - existe `empresa`
  - existe relacion `usuarios.empresa -> empresa.id`
  - ya hay una base para aislamiento por empresa

### 3.3 Base de datos (implementado)

En Prisma actual:
- `empresa`
- `tipo_usuario`
- `usuarios`

Relacion clave multi-tenant:
- `usuarios.empresa` (nullable) referencia `empresa.id`

Migraciones reales detectadas:
- `20260808173000_init_auth_schema`
- `20260809003627_add_empresa`

### 3.4 Frontend administrator (implementado)

- Login contra backend
- Exige `esAdministrador` para entrar
- Guard de ruta de administrador
- Interceptor de Authorization Bearer
- Pantallas funcionales base:
  - companies
  - users
  - dashboard, labels, products, stores, files, audit, settings
- Modulos de companies y users conectados a API real

### 3.5 Frontend customer (implementado)

- Login contra backend
- Guard de autenticacion (sin validacion admin)
- Interceptor de Authorization Bearer
- Shell y paginas base alineadas al administrador (con alcance mas simple)

### 3.6 Integracion ZKONG actual (implementado parcialmente)

En `encriptar/encrypt.py` existe flujo funcional de login ZKONG:
1. GET `/zk/user/getErpPublicKey`
2. cifrado RSA PKCS1v15 de password
3. POST `/zk/user/login` con `account`, `loginType`, `password` cifrado

Este script ya es la ruta autorizada para obtener un token de ZKONG a partir de `account` y `password`. El backend debe usarlo como adapter oficial de autenticacion proveedor, no implementar un flujo alternativo manual.

---

## 4) Hallazgos criticos de riesgo

1. Secretos hardcodeados en configuracion de runtime (alto riesgo)
- Se detectan credenciales y secretos en archivos de configuracion operativa.
- Debe migrarse a entorno seguro (variables de entorno + secret manager).

2. Configuracion DB no completamente desacoplada (alto riesgo)
- Hay host/usuario/password embebidos en codigo de `database.js`.
- Debe priorizarse lectura desde entorno y fallar rapido si falta configuracion.

3. Tenant isolation aun parcial (alto riesgo funcional)
- Ya existe relacion usuario-empresa.
- Pero no hay enforcement global por empresa para modulos ESL (todavia no creados).

4. Falta capa Provider Abstraction (riesgo de acoplamiento)
- Hoy no hay interfaz `ESLProvider` ni adapter formal.
- El script Python esta aislado y no integrado al backend.

5. Pruebas insuficientes para autorizacion y aislamiento (riesgo medio-alto)
- Hay cobertura minima de creacion de usuario.
- Faltan pruebas de login, expiracion, admin-only, y aislamiento tenant.

---

## 5) Ajuste del requerimiento original al estado real

Este es el ajuste clave para ejecutar sin reescritura:

### 5.1 Lo que YA NO se debe hacer

- No crear proyecto nuevo paralelo.
- No duplicar tabla de empresas.
- No modelar ESL completo antes de cerrar seguridad basica y tenant enforcement.
- No implementar endpoints ZKONG no documentados.

### 5.2 Lo que SI se debe hacer primero

- Fortalecer base actual (seguridad + env + authz).
- Formalizar tenant resolution en backend desde JWT.
- Construir capa provider-agnostic y adapter ZKONG incremental.
- Extender esquema DB por migraciones pequenas y reversibles.

### 5.3 Principio de implementacion

La base de verdad de negocio es nuestra DB.
ZKONG se modela como proveedor externo de ejecucion.

---

## 6) ZKONG API 3.2: capacidades DOCUMENTADAS vs NO DOCUMENTADAS

## 6.1 DOCUMENTADO (segun indice y secciones del PDF)

- Autenticacion
  - 2.1 Obtaining RSA public key
  - 2.2 Log in to ESL Platform
- Productos
  - 3.1 Importing Products in Bulk
  - 3.2 Deleting Products in Bulk
  - 3.6 Get product by barcode
  - 3.8 Paginated query store product information
- Equipos / ESL
  - 4.1 Binding products and price tags
  - 4.2 Batch binding
  - 4.3 Batch unbinding
  - 4.7 Force refresh by barcode
  - 4.12 Batch restart
  - 4.15 Query AP status
  - 4.16 Query ESL status
  - 4.22 Query price tag information
  - 4.24 Query barcode by mac/uuid
- APs
  - 4.13 Adding AP to store
  - 4.14 Deleting AP device
  - 4.15 Query AP status
- Templates
  - 5.1 Importing templates
  - 5.2 Delete template
  - 5.11 Exporting templates
  - 5.12 Enable template
  - 5.13 Disable template
  - 5.14 Query store template
- Tiendas y organizacion
  - 6.1 New stores
  - 6.2 Modify store information
  - 6.3 Query store list
  - 6.4+ interfaces de cuentas/roles de empleado dentro de ZKONG

## 6.2 NO DOCUMENTADO (tratar como gap)

- "Template designer JSON nativo" aceptado por API ZKONG.
- Operaciones avanzadas de dominio comercial propias no mapeadas a endpoint oficial.
- Cualquier endpoint no listado en secciones oficiales del documento.

Regla operativa:
- Si no esta documentado: marcar `NOT_DOCUMENTED` y dejar interfaz preparada sin fake implementation.

---

## 7) Arquitectura objetivo incremental (sobre lo que ya existe)

## Enfoque operativo final adoptado

- El backend NO implementara su propio flujo de autenticacion ZKONG desde cero.
- El backend usara el script Python existente como adapter oficial.
- El flujo de negocio sera:
  1. recibir `account` y `password` desde el portal o desde configuracion segura;
  2. invocar `encriptar/encrypt.py` con esos valores;
  3. obtener como respuesta el payload completo de ZKONG, incluyendo el `token`;
  4. reutilizar ese `token` para las operaciones futuras del proveedor.

## Fase 0 (cerrada en esta sesion)

- Discovery y consolidacion documental.
- Estado real inventariado.
- Priorizacion de brechas y riesgos.

## Fase 1 (obligatoria inmediata) Foundation hardening

1. Seguridad y configuracion
- remover secretos hardcodeados de codigo y compose
- usar variables de entorno obligatorias
- alinear `.env.example` con variables reales en uso

2. Authn/Authz base
- middleware `requireAdmin` backend (no solo guard frontend)
- tenant resolver desde JWT (`req.tenant`)
- helper de autorizacion por empresa

3. Datos
- mantener `empresa` como tenant
- agregar auditoria inicial (`audit_log`)
- agregar constraints/indices para consultas por empresa

4. Calidad
- tests login valido/invalido
- tests de expiracion/activo
- tests admin-only

## Fase 2 Provider abstraction + ZKONG auth adapter

1. Crear interfaz proveedor
- `ESLProvider` con contratos minimos de auth, devices, templates, bindings

2. Implementar adapter ZKONG inicial
- usar `encriptar/encrypt.py` como adapter oficial
- pasar `account` y `password` al script
- recibir JSON con el `token` de ZKONG y cualquier metadata relevante
- mapear errores proveedor -> dominio

3. Mantener compatibilidad temporal con Python
- usar el script Python como fuente de verdad para la autenticacion proveedor
- evitar reescribir la logica criptografica en Node a menos que sea estrictamente necesario

## Fase 3 Dominio ESL minimo viable

1. Entidades minimas
- `locations`
- `esl_devices`
- `products`
- `bindings`
- `operations`

2. Reglas
- toda entidad tenant-scoped debe llevar `empresa_id`
- no usar IDs proveedor como PK interna

3. Operaciones asincronas
- tabla `operations` + estado
- despues cola real (SQS recomendado)

## Fase 4 Portales y flujo operativo

- Admin: companies/users/locations/inventory/provider config
- Customer: products/esl/bindings/operations
- Dashboard con metricas reales por tenant

---

## 8) Modelo de datos recomendado (extension sobre esquema actual)

Partir de:
- `empresa`
- `usuarios`
- `tipo_usuario`

Agregar por migraciones incrementales:

1. `locations`
- id uuid pk
- empresa_id fk empresa
- provider
- provider_store_id
- status
- created_at/updated_at

2. `esl_devices`
- id uuid pk
- empresa_id fk empresa (nullable para inventario global)
- location_id fk locations (nullable)
- provider
- provider_device_id
- barcode
- mac_address
- serial_number
- model
- hw_type
- status
- battery_level
- created_at/updated_at

3. `products`
- id uuid pk
- empresa_id fk empresa
- location_id fk locations nullable
- barcode
- sku
- title
- price fields minimos
- status

4. `bindings`
- id uuid pk
- empresa_id fk empresa
- location_id fk locations
- product_id fk products
- esl_device_id fk esl_devices
- provider
- provider_binding_ref nullable
- bound_at
- unbound_at nullable
- status
- unique parcial para evitar doble binding activo

5. `operations`
- id uuid pk
- empresa_id fk empresa
- user_id fk usuarios
- operation_type
- status
- idempotency_key
- provider
- provider_operation_id
- payload jsonb
- result jsonb
- error_code/error_message
- retry_count
- created_at/updated_at

6. `audit_log`
- id uuid pk
- empresa_id nullable
- user_id nullable
- action
- resource_type
- resource_id
- provider
- request_id
- correlation_id
- result
- created_at

Indices minimos recomendados:
- (`empresa_id`, `status`)
- (`empresa_id`, `location_id`)
- (`empresa_id`, `barcode`)
- unique (`provider`, `provider_device_id`) en `esl_devices`

---

## 9) Contratos API propios (v1) recomendados para siguiente sprint

Mantener estilo actual de backend y versionado `/api/v1`.

Bloque admin:
- `GET /api/v1/empresas`
- `POST /api/v1/empresas`
- `PATCH /api/v1/empresas/:id`

Bloque tenant-scoped nuevo:
- `GET /api/v1/locations`
- `POST /api/v1/locations`
- `GET /api/v1/products`
- `POST /api/v1/products`
- `GET /api/v1/esl/devices`
- `POST /api/v1/esl/bindings`
- `POST /api/v1/esl/bindings:batch`
- `POST /api/v1/esl/unbindings:batch`
- `GET /api/v1/operations`

Regla:
- tenant se toma del JWT, no de query/path del cliente para autorizar acceso.

---

## 10) Reglas de seguridad obligatorias para continuar

1. Nunca exponer credenciales proveedor en frontend.
2. Nunca loggear tokens, passwords ni headers Authorization.
3. Validacion de payload en todas las rutas (zod ya presente, extender).
4. Autorizacion server-side para cada accion sensible.
5. Evitar IDOR: toda consulta tenant-scoped filtra por `empresa_id` autorizado.
6. Auditar acciones de login, usuarios, empresas, bindings y operaciones.

---

## 11) Plan de ejecucion sugerido (2 semanas)

Semana 1
1. Hardening de configuracion/secrets + authz backend admin/tenant.
2. Tests auth y permisos.
3. Migracion DB: `audit_log`, `locations`.
4. Preparar imagen backend para runtime productivo (usuario no-root, healthcheck, logs JSON, variables obligatorias).
5. Definir politica CORS exacta para dominios de frontends administrados en Nginx.

Semana 2
1. Provider interface + ZKONG auth adapter.
2. Migracion DB: `esl_devices`, `products`, `bindings`, `operations`.
3. Endpoints minimos de locations/products/devices con tenant isolation.
4. Endurecimiento Nginx en EC2 (TLS, headers de seguridad, rate limiting basico, cache-control para assets).

---

## 12) Definition of Done ajustada al estado actual

Una entrega se considera completa cuando:

1. Build backend y frontends exitoso.
2. Migraciones aplican sin intervencion manual.
3. Pruebas de auth/tenant pasan.
4. Endpoint nuevo incluye:
- validacion de entrada
- autorizacion server-side
- trazabilidad request/correlation id
- manejo de error uniforme
5. Documentacion actualizada en `docs/`.

---

## 13) Decision operativa para este repositorio

A partir de hoy, este documento queda como baseline principal para desarrollo.

El archivo `ESL_PLATFORM_COPILOT_REQUIREMENTS.md` se mantiene como vision funcional amplia, pero la ejecucion tecnica debe seguir este baseline incremental para preservar lo construido y reducir riesgo.

---

## 14) Topologia de despliegue objetivo (confirmada por el equipo)

### 14.1 Distribucion de componentes

- Backend: contenedor Docker (API principal) ejecutado en una instancia EC2 con Docker instalado y publicado por Nginx reverse proxy.
- Frontend administrator: maquina EC2 servida por Nginx.
- Frontend customer: maquina EC2 servida por Nginx.
- Base de datos: PostgreSQL RDS.

Arquitectura de red recomendada:

- Frontends EC2 en subred publica (solo 80/443 expuesto).
- Backend en EC2 con Docker, sin exponer directamente el puerto del contenedor a internet; publicacion via Nginx reverse proxy en 443.
- RDS en subred privada, sin acceso publico.

### 14.4 Operacion esperada del backend en EC2 + Docker

1. La imagen backend se despliega via `docker compose` o servicio equivalente en la EC2.
2. El contenedor se ejecuta con `restart` policy para recuperacion automatica.
3. El host EC2 expone solo los puertos estrictamente necesarios.
4. Variables sensibles se inyectan en runtime (no en imagen).
5. Logs del contenedor se centralizan (CloudWatch o equivalente).
6. Nginx del host EC2 enruta `https://api.<dominio>` hacia el contenedor backend por red interna local (ejemplo `127.0.0.1:5000` o red Docker privada).

### 14.2 Flujo de trafico esperado

1. Usuario entra por HTTPS a Nginx (frontend admin o customer).
2. SPA consume API backend por dominio API dedicado (HTTPS) servido por Nginx reverse proxy en la EC2 del backend.
3. Backend consulta RDS y proveedor ZKONG.
4. Respuesta vuelve a frontend sin exponer secretos de proveedor.

### 14.3 Implicaciones directas sobre el requerimiento

1. CORS debe quedar por allowlist de dominios finales, no `origin: true` abierto en produccion.
2. Frontend no almacena credenciales de proveedor ni secretos de backend.
3. La autorizacion real continua en backend aunque Nginx y guards frontend existan.
4. Todo endpoint tenant-scoped debe filtrar por empresa derivada del JWT.

---

## 15) Seguridad ampliada para Docker backend + Nginx en EC2

### 15.1 Backend en Docker

Controles obligatorios:

1. Imagen minima y no-root:
- usar usuario no privilegiado en runtime
- evitar herramientas innecesarias en imagen final

2. Secretos y configuracion:
- ningun secreto en Dockerfile ni en codigo fuente
- cargar `JWT_SECRET`, `DATABASE_URL`, credenciales ZKONG desde entorno seguro (ideal: AWS Secrets Manager + inyeccion en runtime)
- fallo rapido al iniciar si faltan variables criticas

3. Seguridad de API:
- limites de request body por ruta
- rate limit por IP y por endpoint sensible (`/auth/login`)
- timeout a llamadas salientes (RDS/ZKONG)
- mapper de errores para no filtrar internals

4. Observabilidad:
- logs estructurados JSON
- incluir request_id, correlation_id, tenant_id, user_id
- excluir Authorization y secretos

5. Hardening del host EC2 (obligatorio):
- SSH solo por IP administrativa o bastion
- parches de seguridad del sistema operativo al dia
- usuario operativo sin privilegios de root para despliegues
- firewall/SG cerrados por defecto
- rotacion de llaves y control de acceso por IAM

6. Reverse proxy Nginx para API (obligatorio):
- terminar TLS en Nginx con certificados validos
- reenviar cabeceras `X-Forwarded-For`, `X-Forwarded-Proto`, `Host`
- configurar `client_max_body_size` segun endpoints permitidos
- aplicar timeouts de proxy y limites basicos por IP
- bloquear metodos no usados cuando aplique

### 15.2 Nginx en EC2 (ambos frontends)

Controles obligatorios:

1. TLS fuerte:
- forzar HTTPS
- deshabilitar TLS obsoleto
- redirigir HTTP -> HTTPS

2. Security headers desde Nginx:
- `Strict-Transport-Security`
- `X-Content-Type-Options`
- `Referrer-Policy`
- `X-Frame-Options` (o `frame-ancestors` por CSP)
- `Content-Security-Policy` ajustada a la SPA

3. Hardening de servido estatico:
- deshabilitar listing de directorios
- cache larga para assets versionados
- `no-store` para `index.html`

4. Restriccion de origen hacia API:
- frontends solo apuntan a dominio API oficial
- bloquear mezclas de ambientes (dev/prod)

### 15.3 Red y acceso AWS

1. Security Groups:
- EC2 frontend: permitir 80/443 publico; SSH restringido por IP administrativa
- Backend/API en EC2 Docker: permitir solo 443/80 publico para Nginx reverse proxy; no exponer puerto interno del contenedor a internet
- RDS: permitir solo desde backend

2. IAM y secretos:
- credenciales de servicio por rol IAM
- sin secretos en repositorio ni en archivos de despliegue compartidos

3. Proteccion perimetral:
- evaluar AWS WAF en capa de entrada publica
- registrar auditoria de accesos y cambios operativos

---

## 16) Ajustes concretos de implementacion a ejecutar en la siguiente fase

1. Backend
- parametrizar completamente DB host/user/password en runtime (sin valores hardcodeados)
- separar configuracion `development` vs `production`
- agregar middleware `requireAdmin` y `tenantResolver`
- definir estrategia de despliegue en EC2 Docker (compose, reinicio automatico, rotacion de logs, versionado de imagen)

2. Frontends en Nginx
- definir archivos de entorno por ambiente con `apiBaseUrl` por dominio
- no compilar endpoints de desarrollo en build productivo

3. DevOps
- agregar documento `docs/DEPLOYMENT_SECURITY_CHECKLIST.md` con checklist de salida a produccion
- agregar healthcheck de contenedor y readiness de API
- agregar plantilla de `nginx.conf` para reverse proxy del backend en EC2

4. Validacion
- pruebas de CORS con origen permitido/no permitido
- pruebas de expiracion JWT y rechazo por tenant cruzado

---

## 17) Definition of Done ampliada para este modelo de despliegue

Adicional a la DoD actual, una entrega productiva debe cumplir:

1. Backend container arranca sin secretos embebidos en imagen o codigo.
2. Backend en EC2 Docker tiene politica de reinicio, logs centralizados y puertos minimizados.
3. Nginx reverse proxy de la API en EC2 esta configurado con TLS, forwarded headers y sin exposicion publica del puerto interno del contenedor.
4. Nginx en ambos frontends fuerza HTTPS y expone headers de seguridad definidos.
5. CORS restringido a dominios oficiales de admin/customer.
6. RDS no es accesible publicamente.
7. Logs no contienen secretos ni tokens.
8. Se evidencia prueba de aislamiento tenant en endpoints de dominio.
