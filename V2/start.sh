#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ ! -f .env ]]; then
    if [[ ! -f .env.example ]]; then
        echo "Error: falta V2/.env.example. Actualiza el repositorio antes de iniciar." >&2
        exit 1
    fi

    (umask 077; cp .env.example .env)
    echo "Se creo V2/.env desde .env.example; el API aun no se ha iniciado." >&2
    echo "Edita .env con nano .env y configura V2_DB_USER, V2_DB_PASSWORD, V2_JWT_SECRET," >&2
    echo "V2_SECRET_ENCRYPTION_KEY, V2_BOOTSTRAP_ADMIN_EMAIL y V2_BOOTSTRAP_ADMIN_PASSWORD." >&2
    echo "Despues ejecuta bash start.sh nuevamente. No subas .env a Git." >&2
    exit 1
fi

if grep -Eq '^(V2_DB_PASSWORD|V2_JWT_SECRET|V2_SECRET_ENCRYPTION_KEY|V2_BOOTSTRAP_ADMIN_PASSWORD)=.*replace-with-' .env; then
    echo "Error: V2/.env contiene secretos de ejemplo. Reemplazalos antes de iniciar." >&2
    exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
    echo "Error: Docker no está instalado o no está disponible en PATH." >&2
    exit 1
fi

RDS_CA="infrastructure/db/certs/global-bundle.pem"
if [[ ! -s "$RDS_CA" ]]; then
    if ! command -v curl >/dev/null 2>&1; then
        echo "Error: curl es necesario para descargar el certificado TLS de AWS RDS." >&2
        exit 1
    fi

    mkdir -p "$(dirname "$RDS_CA")"
    curl --fail --location --silent --show-error \
        https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
        --output "$RDS_CA"
fi

if [[ ! -s "$RDS_CA" ]]; then
    echo "Error: no se encontró el certificado TLS de AWS RDS en $RDS_CA." >&2
    exit 1
fi

docker compose --env-file .env -f docker-compose.rds.yml up -d --build --force-recreate
docker compose --env-file .env -f docker-compose.rds.yml ps
