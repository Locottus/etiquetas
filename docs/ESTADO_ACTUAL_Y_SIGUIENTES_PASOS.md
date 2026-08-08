# Estado Actual y Siguientes Pasos

Fecha de registro: 2026-08-08
Workspace: `C:/angular/etiquetas`

## 1. Estado actual del proyecto

El proyecto ya cuenta con una integracion funcional basica entre frontend, backend y base de datos PostgreSQL.

### Frontend

- Proyecto Angular renombrado a `frontend-customer`.
- Idiomas disponibles:
  - Ingles
  - Espanol
  - Frances
  - Portugues
- El menu lateral izquierdo solo se renderiza cuando el login es exitoso.
- Las rutas protegidas siguen usando `authGuard`, por lo que no son accesibles manualmente sin autenticacion.
- El frontend se sirve en:
  - `http://localhost:4200`

### Backend

- API Express funcional en:
  - `http://localhost:5000/api/v1`
- Health check disponible en:
  - `http://localhost:5000/api/v1/health`
- Login conectado a PostgreSQL.
- Usuario semilla creado automaticamente al iniciar el backend.

### Base de datos

- PostgreSQL corriendo en:
  - `localhost:5432`
- Base de datos actual:
  - `esl_portal`
- Usuario actual:
  - `esl_user`

## 2. Servicios activos verificados

Estado verificado al momento de crear este archivo:

- `esl-backend` -> Up
- `esl-postgres` -> Up (healthy)
- `frontend-customer` -> Up

Puertos publicados:

- Frontend: `4200`
- Backend: `5000`
- PostgreSQL: `5432`

## 3. Credenciales actuales de arranque

Usuario semilla para login:

- Email: `admin@esl.local`
- Password: `admin1234`

Nota:
Estas credenciales son solo de arranque/desarrollo y deben cambiarse o endurecerse antes de usar el proyecto en un entorno real.

## 4. Archivos y piezas importantes ya creadas

### Infraestructura

- `docker-compose.yml`
- `backend/Dockerfile`
- `frontend/Dockerfile`
- `.gitignore`

### Backend

- `backend/src/app.js`
- `backend/src/server.js`
- `backend/src/config/database.js`
- `backend/src/modules/auth/auth.routes.js`
- `backend/src/modules/auth/auth.service.js`
- `backend/src/modules/auth/auth.repository.js`
- `backend/src/modules/health/health.routes.js`
- `backend/src/middlewares/request-id.middleware.js`
- `backend/src/middlewares/error-handler.middleware.js`
- `backend/.env.example`

### Frontend

- `frontend/src/app/app.ts`
- `frontend/src/app/app.html`
- `frontend/src/app/app.routes.ts`
- `frontend/src/app/core/guards/auth.guard.ts`
- `frontend/src/app/core/interceptors/auth.interceptor.ts`
- `frontend/src/app/core/services/auth.service.ts`
- `frontend/src/app/core/services/localization.service.ts`
- `frontend/src/app/pages/*`

### Documentacion ya existente

- `docs/DIAGNOSTICO_INICIAL_ESL.md`
- `docs/MATRIZ_REUSO_ELIMINACION_ESL.md`
- `docs/PLAN_FASE_1_BOOTSTRAP_ESL.md`

## 5. Comandos utiles para retomar el proyecto

### Levantar todo el stack

```powershell
Set-Location C:\angular\etiquetas
docker compose up -d
```

### Ver estado de los servicios

```powershell
Set-Location C:\angular\etiquetas
docker compose ps
```

### Ver logs

```powershell
Set-Location C:\angular\etiquetas
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f postgres
```

### Apagar servicios

```powershell
Set-Location C:\angular\etiquetas
docker compose down
```

### Rebuild si hay cambios estructurales

```powershell
Set-Location C:\angular\etiquetas
docker compose up -d --build
```

### Ejecutar frontend local fuera de Docker

```powershell
Set-Location C:\angular\etiquetas\frontend
npm install
npm start
```

### Ejecutar backend local fuera de Docker

```powershell
Set-Location C:\angular\etiquetas\backend
npm install
npm run dev
```

## 6. Estado del repositorio al momento del guardado

Resumen:

- Hay muchos archivos nuevos en staging o modificados porque el proyecto aun no ha sido consolidado en un primer commit.
- Ademas hay archivos nuevos aun no rastreados, especialmente:
  - `docker-compose.yml`
  - `backend/Dockerfile`
  - `backend/.dockerignore`
  - `frontend/Dockerfile`
  - `frontend/.dockerignore`
  - `backend/src/config/`
  - `backend/src/modules/auth/auth.repository.js`
  - `backend/src/modules/auth/auth.service.js`

## 7. Riesgos o pendientes tecnicos actuales

- El login aun usa JWT simple y token en memoria en frontend.
- No existe todavia un modelo RBAC completo con tablas separadas de roles y permisos.
- La base de datos solo tiene una tabla inicial de usuarios.
- No existen aun migraciones formales ni ORM.
- No existe todavia el dominio ESL real:
  - stores
  - departments
  - products
  - electronic_labels
  - label_assignments
- Las credenciales de entorno son de desarrollo.
- El frontend usa `ng serve` dentro del contenedor, adecuado para desarrollo pero no para produccion.

## 8. Siguientes pasos recomendados

Orden sugerido para continuar mas adelante:

1. Crear modelo RBAC real en base de datos.
   - Tablas sugeridas:
     - `roles`
     - `permissions`
     - `user_roles`
     - `role_permissions`

2. Reemplazar autenticacion basica por una version mas robusta.
   - Sesion segura o estrategia JWT mas completa.
   - Persistencia controlada de sesion.
   - Logout backend si aplica.

3. Crear el dominio inicial ESL.
   - `stores`
   - `departments`
   - `products`
   - `electronic_labels`
   - `label_assignments`

4. Exponer endpoints CRUD reales para el dominio ESL.

5. Conectar el dashboard a datos reales del backend.

6. Agregar migraciones formales.
   - Preferible usar una herramienta consistente en todo el backend.

7. Endurecer seguridad.
   - Secrets management
   - CORS definitivo por ambiente
   - expiracion/refresh
   - validaciones mas estrictas

8. Preparar despliegue productivo.
   - frontend compilado estatico
   - backend con imagen mas endurecida
   - configuracion de produccion

## 9. Punto de reentrada recomendado

Si se retoma luego, comenzar por este orden:

1. Leer este archivo.
2. Leer:
   - `docs/DIAGNOSTICO_INICIAL_ESL.md`
   - `docs/MATRIZ_REUSO_ELIMINACION_ESL.md`
   - `docs/PLAN_FASE_1_BOOTSTRAP_ESL.md`
3. Ejecutar:

```powershell
Set-Location C:\angular\etiquetas
docker compose ps
```

4. Si los contenedores no estan arriba:

```powershell
docker compose up -d --build
```

5. Continuar con RBAC y dominio ESL.
