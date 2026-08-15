#!/usr/bin/env bash
set -euo pipefail

# One-shot backend production redeploy helper.
# Run this on the Ubuntu server from any location.

REPO_ROOT="/home/ubuntu/etiquetas"
BACKEND_DIR="$REPO_ROOT/backend"
COMPOSE_FILE="docker-compose.prod.yml"
CONTAINER_NAME="esl-backend-prod"

echo "[1/10] Move to repository..."
cd "$REPO_ROOT"

echo "[2/10] Git status/branch..."
git status --short || true
git branch -vv || true

echo "[3/10] Update code from remote..."
git fetch --all --prune
git pull --ff-only

echo "[4/10] Verify required source changes before build..."
grep -n "syncPayloadWarning" "$BACKEND_DIR/src/modules/providers/provider.routes.js"
test -f "$BACKEND_DIR/encriptar/encrypt.py"

echo "[5/10] Move to backend folder..."
cd "$BACKEND_DIR"

echo "[6/10] Stop/remove previous backend containers..."
docker-compose -f "$COMPOSE_FILE" down --remove-orphans || true
docker rm -f "$CONTAINER_NAME" 2>/dev/null || true

echo "[7/10] Build backend image (no cache)..."
docker-compose -f "$COMPOSE_FILE" build --no-cache backend

echo "[8/10] Start backend with forced recreate..."
docker-compose -f "$COMPOSE_FILE" up -d --force-recreate backend

echo "[9/10] Validate running container and internals..."
docker-compose -f "$COMPOSE_FILE" ps
docker exec -i "$CONTAINER_NAME" sh -lc "grep -n 'syncPayloadWarning' /app/src/modules/providers/provider.routes.js"
docker exec -i "$CONTAINER_NAME" sh -lc "ls -la /app/encriptar/encrypt.py"
docker exec -i "$CONTAINER_NAME" sh -lc "echo PYTHON_BIN=$PYTHON_BIN; which python3; python3 -V"
docker exec -i "$CONTAINER_NAME" sh -lc "python3 -c 'import requests, cryptography; print(\"python deps ok\")'"

echo "[10/10] Tail backend logs..."
docker-compose -f "$COMPOSE_FILE" logs -n 120 backend

echo "Done. Backend redeploy completed successfully."
