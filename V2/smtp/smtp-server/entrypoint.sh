#!/bin/sh
set -eu

require_match() {
  name=$1
  value=$2
  pattern=$3
  case "$value" in
    *'
'*|*"$(printf '\r')"*) echo "Invalid $name" >&2; exit 1 ;;
  esac
  if ! printf '%s\n' "$value" | grep -Eq "$pattern"; then
    echo "Invalid $name" >&2
    exit 1
  fi
}

: "${SMTP_API_IP:?}" "${SMTP_SENDER_DOMAIN:?}" "${SMTP_FROM_EMAIL:?}" "${SMTP_MYHOSTNAME:?}" "${DKIM_SELECTOR:?}"
require_match SMTP_API_IP "$SMTP_API_IP" '^([0-9]{1,3}\.){3}[0-9]{1,3}$'
require_match SMTP_SENDER_DOMAIN "$SMTP_SENDER_DOMAIN" '^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$'
require_match SMTP_MYHOSTNAME "$SMTP_MYHOSTNAME" '^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$'
require_match DKIM_SELECTOR "$DKIM_SELECTOR" '^[A-Za-z0-9_-]+$'
require_match SMTP_FROM_EMAIL "$SMTP_FROM_EMAIL" '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$'
require_match SMTP_MESSAGE_SIZE_LIMIT "${SMTP_MESSAGE_SIZE_LIMIT:-15728640}" '^[0-9]+$'
case "$SMTP_FROM_EMAIL" in
  *@"$SMTP_SENDER_DOMAIN") ;;
  *) echo "SMTP_FROM_EMAIL must belong to SMTP_SENDER_DOMAIN" >&2; exit 1 ;;
esac

keydir="/var/lib/smtp-dkim/$SMTP_SENDER_DOMAIN/$DKIM_SELECTOR"
mkdir -p "$keydir"
if [ ! -f "$keydir/$DKIM_SELECTOR.private" ]; then
  opendkim-genkey -D "$keydir" -d "$SMTP_SENDER_DOMAIN" -s "$DKIM_SELECTOR" -b 2048
fi
chown -R opendkim:opendkim /var/lib/smtp-dkim
chmod 700 "$keydir"
chmod 600 "$keydir/$DKIM_SELECTOR.private"

printf '127.0.0.1\n%s\n' "$SMTP_API_IP" > /etc/opendkim-internal-hosts
cat > /etc/opendkim.conf <<EOF
Syslog yes
Mode s
Canonicalization relaxed/simple
UserID opendkim
Socket inet:8891@127.0.0.1
Domain $SMTP_SENDER_DOMAIN
Selector $DKIM_SELECTOR
KeyFile $keydir/$DKIM_SELECTOR.private
InternalHosts /etc/opendkim-internal-hosts
EOF

printf '%s OK\n' "$SMTP_FROM_EMAIL" > /etc/postfix/allowed_senders
postmap /etc/postfix/allowed_senders
postconf -e "myhostname = $SMTP_MYHOSTNAME"
postconf -e "myorigin = $SMTP_SENDER_DOMAIN"
postconf -e 'inet_interfaces = all'
postconf -e 'inet_protocols = ipv4'
postconf -e 'mydestination ='
postconf -e "mynetworks = 127.0.0.0/8, $SMTP_API_IP/32"
postconf -e 'smtpd_client_restrictions = permit_mynetworks, reject'
postconf -e 'smtpd_sender_restrictions = check_sender_access hash:/etc/postfix/allowed_senders, reject'
postconf -e 'smtpd_relay_restrictions = permit_mynetworks, reject'
postconf -e 'smtpd_recipient_restrictions = reject_non_fqdn_recipient, permit_mynetworks, reject'
postconf -e 'smtpd_tls_security_level = none'
postconf -e 'smtpd_milters = inet:127.0.0.1:8891'
postconf -e 'non_smtpd_milters = inet:127.0.0.1:8891'
postconf -e 'milter_default_action = tempfail'
postconf -e 'smtp_tls_CAfile = /etc/ssl/certs/ca-certificates.crt'
postconf -e "message_size_limit = ${SMTP_MESSAGE_SIZE_LIMIT:-15728640}"
postconf -e 'maillog_file = /dev/stdout'
postconf -e 'smtp_sasl_auth_enable = no'
postconf -e 'relayhost ='

case "${SMTP_DELIVERY_MODE:-direct}" in
  direct)
    postconf -e 'smtp_tls_security_level = may'
    ;;
  relay)
    : "${SMTP_RELAY_HOST:?}" "${SMTP_RELAY_PORT:?}" "${SMTP_RELAY_USER:?}"
    require_match SMTP_RELAY_HOST "$SMTP_RELAY_HOST" '^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$'
    require_match SMTP_RELAY_PORT "$SMTP_RELAY_PORT" '^[0-9]{1,5}$'
    require_match SMTP_RELAY_USER "$SMTP_RELAY_USER" '^[^[:space:]:]+$'
    if [ ! -s /run/smtp-secrets/relay_password ]; then
      echo "Missing relay password in /run/smtp-secrets/relay_password" >&2; exit 1
    fi
    password=$(cat /run/smtp-secrets/relay_password)
    require_match relay_password "$password" '^[^[:space:]]+$'
    umask 077
    printf '[%s]:%s %s:%s\n' "$SMTP_RELAY_HOST" "$SMTP_RELAY_PORT" "$SMTP_RELAY_USER" "$password" > /etc/postfix/sasl_passwd
    unset password
    postmap /etc/postfix/sasl_passwd
    postconf -e "relayhost = [$SMTP_RELAY_HOST]:$SMTP_RELAY_PORT"
    postconf -e 'smtp_sasl_auth_enable = yes'
    postconf -e 'smtp_sasl_password_maps = hash:/etc/postfix/sasl_passwd'
    postconf -e 'smtp_sasl_security_options = noanonymous'
    postconf -e 'smtp_tls_security_level = verify'
    ;;
  *) echo "SMTP_DELIVERY_MODE must be direct or relay" >&2; exit 1 ;;
esac

opendkim -x /etc/opendkim.conf
exec postfix start-fg
