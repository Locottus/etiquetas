#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ ! -f .env ]]; then
    echo "Error: falta V2/.env. Copia el archivo con las credenciales reales antes de iniciar." >&2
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

exec docker compose --env-file .env -f docker-compose.rds.yml up -d --build --force-recreate
