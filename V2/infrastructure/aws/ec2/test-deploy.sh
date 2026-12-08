#!/usr/bin/env bash
set -Eeuo pipefail

test -f /.dockerenv || { echo "Run only in a disposable Docker container." >&2; exit 1; }
test ! -e /home/ubuntu/etiquetas
test ! -e /var/www/html
mkdir -p /home/ubuntu/etiquetas/V2/infrastructure/db/certs /var/www/html /fixtures /mock-bin
printf 'original\n' > /var/www/html/index.html
printf 'new\n' > /fixtures/index.html
printf 'env\n' > /home/ubuntu/etiquetas/V2/.env
printf 'cert\n' > /home/ubuntu/etiquetas/V2/infrastructure/db/certs/global-bundle.pem
printf 'old compose\n' > /home/ubuntu/etiquetas/V2/docker-compose.rds.yml
printf 'new compose\n' > /fixtures/docker-compose.rds.yml
printf 'image\n' > /fixtures/backend.tar.gz
tar -czf /fixtures/admin.tar.gz -C /fixtures index.html
cat > /mock-bin/aws <<'EOF'
#!/usr/bin/env bash
set -eu
test "$1" = s3
test "$2" = cp
cp "/fixtures/${3##*/}" "$4"
EOF
cat > /mock-bin/docker <<'EOF'
#!/usr/bin/env bash
set -eu
case "$1" in
  inspect) echo old-image ;;
  load) : ;;
  exec) : ;;
  compose)
    printf '%s %s\n' "$V2_RELEASE_IMAGE" "$*" >> /fixtures/docker.log
    if [[ " $* " == *" run "* && ${FAIL_MIGRATION:-0} == 1 ]]; then exit 1; fi
    if [[ " $* " == *" up "* && ${FAIL_DEPLOY:-0} == 1 && ! -f /fixtures/failed-once ]]; then
      touch /fixtures/failed-once
      exit 1
    fi ;;
  *) exit 1 ;;
esac
EOF
cat > /mock-bin/curl <<'EOF'
#!/usr/bin/env bash
if [[ ${FAIL_HTTP:-0} == 1 ]]; then exit 1; fi
while (($#)); do
  if [[ $1 == -o ]]; then cp /var/www/html/index.html "$2"; exit; fi
  shift
done
EOF
chmod +x /mock-bin/aws /mock-bin/docker /mock-bin/curl
export PATH="/mock-bin:$PATH"
bucket=release-bucket
revision=0123456789012345678901234567890123456789-1-1
image_sha=$(sha256sum /fixtures/backend.tar.gz | cut -d' ' -f1)
compose_sha=$(sha256sum /fixtures/docker-compose.rds.yml | cut -d' ' -f1)
admin_sha=$(sha256sum /fixtures/admin.tar.gz | cut -d' ' -f1)
backend=/repo/V2/infrastructure/aws/ec2/deploy-backend.sh
frontend=/repo/V2/infrastructure/aws/ec2/deploy-frontend.sh

if FAIL_MIGRATION=1 bash "$backend" "$bucket" "$revision" "$image_sha" "$compose_sha"; then
  echo "Pending migrations must block deployment." >&2; exit 1
fi
if grep -q ' up ' /fixtures/docker.log; then
  echo "Backend was replaced before migration check passed." >&2; exit 1
fi
if FAIL_DEPLOY=1 bash "$backend" "$bucket" "$revision" "$image_sha" "$compose_sha"; then
  echo "Failed backend deployment must report failure." >&2; exit 1
fi
test "$(grep -c ' up ' /fixtures/docker.log)" = 2
grep -q '^old-image .* up ' /fixtures/docker.log
test ! -f /home/ubuntu/etiquetas/V2/.deploy-ec2/compose.yml
bash "$backend" "$bucket" "$revision" "$image_sha" "$compose_sha"
cmp /fixtures/docker-compose.rds.yml /home/ubuntu/etiquetas/V2/.deploy-ec2/compose.yml

if FAIL_HTTP=1 bash "$frontend" "$bucket" "$revision" "$admin_sha" admin; then
  echo "Failed frontend health check must report failure." >&2; exit 1
fi
test "$(cat /var/www/html/index.html)" = original
revision=0123456789012345678901234567890123456789-1-2
bash "$frontend" "$bucket" "$revision" "$admin_sha" admin
test "$(cat /var/www/html/index.html)" = new
revision=0123456789012345678901234567890123456789-1-3
if FAIL_HTTP=1 bash "$frontend" "$bucket" "$revision" "$admin_sha" admin; then
  echo "Failed frontend update must report failure." >&2; exit 1
fi
test "$(cat /var/www/html/index.html)" = new
if bash "$frontend" "$bucket" "$revision" 0000000000000000000000000000000000000000000000000000000000000000 admin; then
  echo "Invalid artifact checksum must block deployment." >&2; exit 1
fi
test "$(cat /var/www/html/index.html)" = new
echo "EC2 deployment tests passed."
