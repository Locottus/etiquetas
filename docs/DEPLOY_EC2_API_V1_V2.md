# Deploy en EC2: API V1 y V2 separados

## 1. Resumen de puertos y rutas

| | V1 | V2 |
|---|---|---|
| Compose backend | `backend/docker-compose.prod.yml` (contenedor `esl-backend-prod`) | `V2/docker-compose.yml` o `V2/docker-compose.rds.yml` (contenedor `esl-v2-backend`) |
| Puerto host -> contenedor | `5000:5000` | `127.0.0.1:${V2_BACKEND_HOST_PORT:-5002}:5000` |
| Prefijo API | `/api/v1` | `/api/v2` |
| Health | `/api/v1/health` | `/api/v2/ready` |
| Frontend admin / customer (dev) | 4201 / 4200 | 4202 / 4203 |
| URL API en frontend | `frontend-*/src/app/core/config/api.config.ts`: local `http://localhost:5000/api/v1`, prod `https://api.fast-price.com/api/v1` | rutas relativas `/api/v2/...`; en dev `proxy.conf.json` -> `http://localhost:5002` |

El puerto interno del contenedor es 5000 en ambos; solo cambia el puerto publicado en el host.

## 2. Backend V1

```bash
cd backend
# requiere .env.production
docker compose -f docker-compose.prod.yml up -d --build
curl http://127.0.0.1:5000/api/v1/health
```

## 3. Backend V2

```bash
cd V2
# requiere V2/.env con: V2_DB_PASSWORD, V2_JWT_SECRET,
# V2_BOOTSTRAP_ADMIN_EMAIL, V2_BOOTSTRAP_ADMIN_PASSWORD
# opcional: V2_BACKEND_HOST_PORT (default 5002)
docker compose up -d --build            # Postgres local en contenedor
# o con RDS:
docker compose -f docker-compose.rds.yml up -d --build
curl http://127.0.0.1:5002/api/v2/ready
```

V2 publica en `127.0.0.1`, por lo que solo es accesible a traves de nginx.

## 4. Nginx (reverse proxy)

Base: `docs/nginx-api.fast-price.com.conf` (hoy solo enruta `/api/v1/` a `127.0.0.1:5000`).
Para V2 agregar en el mismo `server` (dominio `api.fast-price.com`):

```nginx
upstream esl_backend_v2 {
    server 127.0.0.1:5002;
    keepalive 32;
}

location = /api/v2 { proxy_pass http://esl_backend_v2; }
location /api/v2/  { proxy_pass http://esl_backend_v2; }
```

Alternativa: un subdominio aparte (p. ej. `api-v2.fast-price.com`) con su propio `server`.
Luego `sudo nginx -t && sudo systemctl reload nginx`.

Security Group de EC2: abrir solo 80/443. No abrir 5000 ni 5002.

## 5. Frontends

- V1 (`frontend-administrator`, `frontend-customer`): fuera de localhost usan
  `https://api.fast-price.com/api/v1` (ver `api.config.ts`). Compilar con `ng build` y servir los estaticos con nginx.
- V2 (`V2/apps/frontend-administrator-v2`, `frontend-customer-v2`): llaman a `/api/v2/...` con ruta relativa,
  asi que en produccion nginx debe servir el frontend y enrutar `/api/v2/` al backend V2 en el mismo origen
  (o ajustar el servicio HTTP si la API queda en otro dominio).
  - Administrador en servidor independiente: `npm run build` o `npm run build:ec2` publica en `/`. Sirve el contenido de `browser` en la raiz publica y configura el proxy `/api/v2/` al backend V2.
  - Administrador en servidor compartido: `npm run build -- --base-href /administrator/`.
  - Ejemplo de ubicacion estatica: `location /administrator/ { alias /var/www/administrator-v2/; try_files $uri $uri/ /administrator/index.html; }`

## 6. Checklist de deploy

1. `git pull` en el EC2.
2. Levantar V1 y/o V2 (secciones 2 y 3) y validar health local.
3. Actualizar nginx (seccion 4), `nginx -t`, reload.
4. Compilar y publicar frontends (seccion 5).
5. Verificar: `https://api.fast-price.com/api/v1/health` y la ruta equivalente de V2 (`/api/v2/ready`).
6. Confirmar que 5000/5002 no son accesibles desde el exterior.

## 7. Notas

- Las credenciales de BD y secretos no deben estar en el compose; usar `.env.production` / `V2/.env` (fuera de git).
- El `docker-compose.yml` raiz es de desarrollo y contiene credenciales; no usarlo en EC2.
