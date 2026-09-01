# Manual: Build del backend para produccion en Docker

Este documento explica como construir y ejecutar el backend en modo produccion usando Docker, sin dependencias de desarrollo (por ejemplo, `nodemon`) y sin montar volumenes de codigo.

## 1) Prerequisitos

- Docker Desktop instalado y en ejecucion.
- Estar ubicado en la raiz del repo (`c:\angular\etiquetas`).
- Tener lista la configuracion de variables de entorno de produccion (DB, JWT, etc.).

## 2) Crear un Dockerfile de produccion

En `backend/`, crear un archivo llamado `Dockerfile.prod` con este contenido:

```dockerfile
FROM node:24-alpine

WORKDIR /app

# Instala solo dependencias necesarias para runtime
COPY package*.json ./
RUN npm ci --omit=dev

# Copia codigo fuente
COPY . .

# Puerto del backend
EXPOSE 5000

# Arranque en modo produccion (sin nodemon)
CMD ["npm", "run", "start:container"]
```

## 3) Preparar variables de entorno de produccion

No uses secretos hardcodeados en `docker-compose.yml` para produccion.

Crea un archivo `backend/.env.production` (ejemplo):

```env
PORT=5000
JWT_SECRET=<cambiar-por-valor-seguro>
JWT_EXPIRES_IN=30d
DB_HOST=<host>
DB_PORT=5432
DB_NAME=<database>
DB_USER=<user>
DB_PASSWORD=<password>
DB_SSL=true
DATABASE_URL=postgresql://<user>:<password>@<host>:5432/<database>
SEED_ADMIN_EMAIL=admin@esl.local
SEED_ADMIN_PASSWORD=<password-seguro>
```

## 4) Build de imagen de produccion

Desde la raiz del repo:

```powershell
docker build -f backend/Dockerfile.prod -t esl-backend:prod backend
```

Si ya estas ubicado dentro de `backend/` (por ejemplo `/home/ubuntu/etiquetas/backend`):

```bash
docker build -f Dockerfile.prod -t esl-backend:prod .
```

## 5) Ejecutar contenedor en produccion

```powershell
docker run -d --name esl-backend-prod --restart unless-stopped -p 5000:5000 --env-file backend/.env.production esl-backend:prod
```

## 6) Verificar que esta arriba

```powershell
docker ps --filter "name=esl-backend-prod"
docker logs -f esl-backend-prod
```

Si tu backend tiene endpoint de salud:

```powershell
curl http://localhost:5000/health
```

## 7) Actualizar a una nueva version

```powershell
docker stop esl-backend-prod
docker rm esl-backend-prod
docker build -f backend/Dockerfile.prod -t esl-backend:prod backend
docker run -d --name esl-backend-prod --restart unless-stopped -p 5000:5000 --env-file backend/.env.production esl-backend:prod
```

## 8) (Opcional) Version con docker compose para produccion

Si prefieres compose, crea `docker-compose.prod.yml` en la raiz:

```yaml
services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile.prod
    image: esl-backend:prod
    container_name: esl-backend-prod
    restart: unless-stopped
    ports:
      - "5000:5000"
    env_file:
      - ./backend/.env.production
```

Levantar:

```powershell
docker compose -f docker-compose.prod.yml up -d --build
```

Parar:

```powershell
docker compose -f docker-compose.prod.yml down
```

## Notas importantes

- El `Dockerfile` actual del backend usa `dev:container` con `nodemon`, que es ideal para desarrollo pero no para produccion.
- Para produccion evita montar volumenes de codigo (`./backend:/app`).
- Rota credenciales y secretos antes de desplegar.
