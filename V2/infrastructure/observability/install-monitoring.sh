#!/usr/bin/env bash
# Installs Prometheus + Alertmanager next to the ESL V2 API (Ubuntu + Docker), listening on 127.0.0.1 only.
#
# Usage (as root):
#   sudo API_ENV_FILE=/ruta/V2/.env ALERT_EMAIL_TO=soporte@dominio.com SMTP_HOST=smtp.dominio.com:587 \
#        SMTP_FROM=alertas@dominio.com SMTP_USER=alertas@dominio.com ./install-monitoring.sh
#   sudo API_ENV_FILE=/ruta/V2/.env SLACK_CHANNEL='#alertas' ./install-monitoring.sh      # pide el webhook de Slack
#   sudo ./install-monitoring.sh --test-alert     # envía una alerta de prueba al receptor configurado
#   sudo ./install-monitoring.sh --status         # muestra estado del scraping y alertas activas
#   sudo ./install-monitoring.sh --uninstall      # elimina contenedores (conserva datos y configuración)
#
# Variables opcionales:
#   API_TARGET         host:puerto del backend visto desde el servidor (default 127.0.0.1:5002)
#   API_ENV_FILE       .env del backend; si se indica, se escribe V2_METRICS_TOKEN en él
#   API_COMPOSE_FILE   docker-compose del backend; si se indica junto a API_ENV_FILE, reinicia el backend
#   RULES_FILE         reglas (default: prometheus.rules.yml junto a este script)
#   INSTALL_DIR        default /opt/esl-v2-monitoring (/var/snap/docker/common/esl-v2-monitoring con Docker snap)
#   RETENTION          retención de Prometheus (default 15d)
#   PROMETHEUS_MEMORY / ALERTMANAGER_MEMORY  límites de memoria (default 256m / 64m)
# Los secretos (token, contraseña SMTP, webhook) se guardan en archivos 0400 y nunca se imprimen.
set -euo pipefail

# Snap-confined Docker cannot bind-mount from /opt; its common area is mountable.
if [ -z "${INSTALL_DIR:-}" ] && command -v snap >/dev/null 2>&1 && snap list docker >/dev/null 2>&1; then
  INSTALL_DIR=/var/snap/docker/common/esl-v2-monitoring
fi
INSTALL_DIR="${INSTALL_DIR:-/opt/esl-v2-monitoring}"
SECRETS_DIR="$INSTALL_DIR/secrets"
API_TARGET="${API_TARGET:-127.0.0.1:5002}"
RETENTION="${RETENTION:-15d}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RULES_FILE="${RULES_FILE:-$SCRIPT_DIR/prometheus.rules.yml}"
PROMETHEUS_IMAGE="prom/prometheus:v2.55.1"
ALERTMANAGER_IMAGE="prom/alertmanager:v0.27.0"
# Official images run as nobody; secret files must be readable by that uid.
CONTAINER_UID=65534

log()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[aviso]\033[0m %s\n' "$*" >&2; }
fail() { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; exit 1; }

require_root() { [ "$(id -u)" -eq 0 ] || fail "Ejecuta con sudo/root."; }
compose() { docker compose -f "$INSTALL_DIR/docker-compose.yml" "$@"; }

write_secret() { # $1 file, $2 value
  ( umask 077; printf '%s' "$2" > "$1" )
  chown "$CONTAINER_UID:$CONTAINER_UID" "$1"
  chmod 0400 "$1"
}

# Reads the bearer header from a file descriptor so the token never appears in the process list.
curl_metrics() {
  curl -s -o /dev/null -w '%{http_code}' -H @<(printf 'Authorization: Bearer %s' "$(cat "$SECRETS_DIR/metrics.token")") "http://${API_TARGET}/api/v2/metrics"
}

check_prerequisites() {
  command -v docker >/dev/null || fail "Docker no está instalado."
  docker compose version >/dev/null 2>&1 || fail "Falta el plugin 'docker compose' (v2)."
  command -v curl >/dev/null || apt-get install -y curl >/dev/null
  command -v openssl >/dev/null || apt-get install -y openssl >/dev/null
  [ -f "$RULES_FILE" ] || fail "No se encontró el archivo de reglas: $RULES_FILE"
}

ensure_token() {
  mkdir -p "$SECRETS_DIR"
  chown "$CONTAINER_UID:$CONTAINER_UID" "$SECRETS_DIR"
  chmod 0700 "$SECRETS_DIR"
  local token_file="$SECRETS_DIR/metrics.token"
  if [ -s "$token_file" ]; then
    log "Token de métricas existente conservado ($token_file)."
  else
    write_secret "$token_file" "$(openssl rand -hex 32)"
    log "Token de métricas generado en $token_file."
  fi

  if [ -n "${API_ENV_FILE:-}" ]; then
    [ -f "$API_ENV_FILE" ] || fail "API_ENV_FILE no existe: $API_ENV_FILE"
    local token tmp
    token="$(cat "$token_file")"
    tmp="$(mktemp)"
    cp -p "$API_ENV_FILE" "$API_ENV_FILE.bak.$(date +%Y%m%d%H%M%S)"
    grep -v '^[[:space:]]*V2_METRICS_TOKEN=' "$API_ENV_FILE" > "$tmp" || true
    printf 'V2_METRICS_TOKEN=%s\n' "$token" >> "$tmp"
    cat "$tmp" > "$API_ENV_FILE"
    rm -f "$tmp"
    unset token
    log "V2_METRICS_TOKEN escrito en $API_ENV_FILE (respaldo .bak creado)."
    if [ -n "${API_COMPOSE_FILE:-}" ]; then
      log "Reiniciando el backend para aplicar el token…"
      docker compose --env-file "$API_ENV_FILE" -f "$API_COMPOSE_FILE" up -d --no-deps backend
    else
      warn "Reinicia el backend para que lea V2_METRICS_TOKEN (o indica API_COMPOSE_FILE)."
    fi
  else
    warn "Sin API_ENV_FILE: agrega manualmente V2_METRICS_TOKEN al .env del backend con el valor de $token_file y reinícialo."
  fi
}

write_alertmanager_config() {
  local receiver
  if [ -n "${ALERT_EMAIL_TO:-}" ]; then
    [ -n "${SMTP_HOST:-}" ] && [ -n "${SMTP_FROM:-}" ] || fail "Para email indica SMTP_HOST (host:puerto) y SMTP_FROM."
    if [ ! -s "$SECRETS_DIR/smtp.password" ]; then
      local password
      read -r -s -p "Contraseña SMTP para ${SMTP_USER:-$SMTP_FROM} (no se mostrará): " password; echo
      [ -n "$password" ] || fail "Contraseña SMTP vacía."
      write_secret "$SECRETS_DIR/smtp.password" "$password"
      unset password
    fi
    receiver="    email_configs:
      - to: '${ALERT_EMAIL_TO}'
        from: '${SMTP_FROM}'
        smarthost: '${SMTP_HOST}'
        auth_username: '${SMTP_USER:-$SMTP_FROM}'
        auth_password_file: /etc/alertmanager/secrets/smtp.password
        require_tls: true
        send_resolved: true"
  elif [ -n "${SLACK_CHANNEL:-}" ]; then
    if [ ! -s "$SECRETS_DIR/slack.webhook" ]; then
      local webhook
      read -r -s -p "URL del webhook de Slack (no se mostrará): " webhook; echo
      [[ "$webhook" == https://hooks.slack.com/* ]] || fail "El webhook debe empezar con https://hooks.slack.com/"
      write_secret "$SECRETS_DIR/slack.webhook" "$webhook"
      unset webhook
    fi
    receiver="    slack_configs:
      - api_url_file: /etc/alertmanager/secrets/slack.webhook
        channel: '${SLACK_CHANNEL}'
        send_resolved: true
        title: '{{ .CommonLabels.severity | toUpper }} · {{ .CommonLabels.alertname }}'
        text: '{{ range .Alerts }}- {{ .Annotations.summary }} {{ .Labels.queue }}{{ .Labels.worker }} {{ end }}'"
  else
    warn "Sin receptor (ALERT_EMAIL_TO o SLACK_CHANNEL): las alertas solo se verán en Alertmanager."
    receiver=""
  fi

  cat > "$INSTALL_DIR/alertmanager.yml" <<EOF
route:
  receiver: operaciones
  group_by: [alertname, queue, worker]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h
receivers:
  - name: operaciones
${receiver}
EOF
}

write_prometheus_config() {
  install -m 0644 "$RULES_FILE" "$INSTALL_DIR/prometheus.rules.yml"
  cat > "$INSTALL_DIR/prometheus.yml" <<EOF
global:
  scrape_interval: 30s
  evaluation_interval: 30s
rule_files:
  - /etc/prometheus/prometheus.rules.yml
alerting:
  alertmanagers:
    - static_configs:
        - targets: ['127.0.0.1:9093']
scrape_configs:
  - job_name: esl-v2
    metrics_path: /api/v2/metrics
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/secrets/metrics.token
    static_configs:
      - targets: ['${API_TARGET}']
EOF
}

write_compose() {
  cat > "$INSTALL_DIR/docker-compose.yml" <<EOF
name: esl-v2-monitoring
services:
  prometheus:
    image: ${PROMETHEUS_IMAGE}
    container_name: esl-v2-prometheus
    restart: unless-stopped
    network_mode: host
    mem_limit: ${PROMETHEUS_MEMORY:-256m}
    command:
      - --config.file=/etc/prometheus/prometheus.yml
      - --storage.tsdb.path=/prometheus
      - --storage.tsdb.retention.time=${RETENTION}
      - --web.listen-address=127.0.0.1:9090
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - ./prometheus.rules.yml:/etc/prometheus/prometheus.rules.yml:ro
      - ./secrets/metrics.token:/etc/prometheus/secrets/metrics.token:ro
      - prometheus-data:/prometheus
  alertmanager:
    image: ${ALERTMANAGER_IMAGE}
    container_name: esl-v2-alertmanager
    restart: unless-stopped
    network_mode: host
    mem_limit: ${ALERTMANAGER_MEMORY:-64m}
    command:
      - --config.file=/etc/alertmanager/alertmanager.yml
      - --storage.path=/alertmanager
      - --web.listen-address=127.0.0.1:9093
      - --cluster.listen-address=
    volumes:
      - ./alertmanager.yml:/etc/alertmanager/alertmanager.yml:ro
      - ./secrets:/etc/alertmanager/secrets:ro
      - alertmanager-data:/alertmanager
volumes:
  prometheus-data:
  alertmanager-data:
EOF
}

validate_configs() {
  log "Validando configuración y reglas…"
  docker run --rm --entrypoint promtool -v "$INSTALL_DIR:/w:ro" "$PROMETHEUS_IMAGE" check rules /w/prometheus.rules.yml
  docker run --rm --entrypoint amtool -v "$INSTALL_DIR/alertmanager.yml:/w/alertmanager.yml:ro" "$ALERTMANAGER_IMAGE" check-config /w/alertmanager.yml
}

verify() {
  log "Verificando que el API publique métricas con el token…"
  local code
  code="$(curl_metrics || true)"
  case "$code" in
    200) log "API: métricas OK (200)." ;;
    404) warn "API respondió 404: el backend aún no tiene V2_METRICS_TOKEN. Configúralo y reinícialo." ;;
    401) warn "API respondió 401: el token del backend no coincide con $SECRETS_DIR/metrics.token." ;;
    *)   warn "API respondió '$code' en http://${API_TARGET} (¿backend detenido o puerto distinto? usa API_TARGET)." ;;
  esac
  local unauth
  unauth="$(curl -s -o /dev/null -w '%{http_code}' "http://${API_TARGET}/api/v2/metrics" || true)"
  [ "$unauth" = "200" ] && warn "¡/api/v2/metrics responde 200 sin token! Revisa la configuración del backend."

  log "Esperando la primera lectura de Prometheus…"
  for _ in $(seq 1 20); do
    if curl -s http://127.0.0.1:9090/api/v1/targets | grep -q '"health":"up"'; then
      log "Prometheus: objetivo esl-v2 UP."
      return 0
    fi
    sleep 3
  done
  warn "Prometheus todavía no ve el objetivo como UP. Revisa: sudo $0 --status"
}

status() {
  echo "--- Contenedores"; compose ps
  echo "--- Objetivo (health / último error)"
  curl -s http://127.0.0.1:9090/api/v1/targets | grep -o '"health":"[a-z]*"\|"lastError":"[^"]*"' || echo "Prometheus no responde."
  echo "--- Alertas activas en Alertmanager"
  docker exec esl-v2-alertmanager amtool alert query --alertmanager.url=http://127.0.0.1:9093 || true
}

test_alert() {
  docker exec esl-v2-alertmanager amtool alert add EslV2PruebaCanal severity=warning \
    --annotation=summary="Prueba del canal de alertas ESL V2 (ignorar)" \
    --end="$(date -u -d '+5 minutes' +%Y-%m-%dT%H:%M:%SZ)" \
    --alertmanager.url=http://127.0.0.1:9093
  log "Alerta de prueba enviada; debe llegar al receptor en ~30 s."
}

main() {
  require_root
  case "${1:-}" in
    --status) status; exit 0 ;;
    --test-alert) test_alert; exit 0 ;;
    --uninstall) compose down; log "Contenedores eliminados; datos y configuración conservados en $INSTALL_DIR."; exit 0 ;;
    "") ;;
    *) fail "Opción desconocida: $1" ;;
  esac
  check_prerequisites
  mkdir -p "$INSTALL_DIR"
  ensure_token
  write_alertmanager_config
  write_prometheus_config
  write_compose
  validate_configs
  log "Iniciando Prometheus y Alertmanager (solo 127.0.0.1)…"
  compose pull -q
  compose up -d
  verify
  cat <<EOF

Listo. Consolas solo locales; desde tu PC usa un túnel SSH:
  ssh -L 9090:127.0.0.1:9090 -L 9093:127.0.0.1:9093 usuario@servidor
  Prometheus  -> http://localhost:9090  (Status > Targets / Alerts)
  Alertmanager-> http://localhost:9093
Probar el canal:    sudo $0 --test-alert
Ver estado:         sudo $0 --status
EOF
}

main "$@"
