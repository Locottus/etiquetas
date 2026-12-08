#!/usr/bin/env bash
set -Eeuo pipefail

bucket=$1
revision=$2
expected_sha=$3
compose_sha=$4
[[ $bucket =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ && $revision =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ && $expected_sha =~ ^[a-f0-9]{64}$ && $compose_sha =~ ^[a-f0-9]{64}$ ]]

cd /home/ubuntu/etiquetas/V2
test -s .env
test -s infrastructure/db/certs/global-bundle.pem
test -f docker-compose.rds.yml
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
aws s3 cp "s3://${bucket}/releases/${revision}/backend.tar.gz" "$work/backend.tar.gz" --only-show-errors
printf '%s  %s\n' "$expected_sha" "$work/backend.tar.gz" | sha256sum --check
aws s3 cp "s3://${bucket}/releases/${revision}/docker-compose.rds.yml" "$work/docker-compose.rds.yml" --only-show-errors
printf '%s  %s\n' "$compose_sha" "$work/docker-compose.rds.yml" | sha256sum --check
docker load --input "$work/backend.tar.gz"

previous=$(docker inspect --format '{{.Image}}' esl-v2-backend)
test -n "$previous"
state_dir="$PWD/.deploy-ec2"
mkdir -p "$state_dir"
previous_compose="$state_dir/compose.yml"
if [[ ! -f $previous_compose ]]; then
  previous_compose="$PWD/docker-compose.rds.yml"
fi
cat > "$work/compose.yml" <<'EOF'
services:
  backend:
    image: ${V2_RELEASE_IMAGE:?V2_RELEASE_IMAGE is required}
EOF
compose() {
  local config=$1
  shift
  docker compose --project-directory "$PWD" --env-file .env -f "$config" -f "$work/compose.yml" "$@"
}
ready() {
  for _ in $(seq 1 30); do
    if docker exec esl-v2-backend node -e "fetch('http://127.0.0.1:5000/api/v2/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
      return 0
    fi
    sleep 2
  done
  return 1
}
export V2_RELEASE_IMAGE="fast-price-v2-release:${revision}"
compose "$work/docker-compose.rds.yml" run -T --rm --no-deps backend npm run db:assert-current

rollback() {
  local status=$?
  trap - ERR
  echo "Deployment failed; restoring previous backend image." >&2
  export V2_RELEASE_IMAGE="$previous"
  if ! compose "$previous_compose" up -d --no-build --no-deps --force-recreate backend || ! ready; then
    echo "Rollback failed; manual intervention required." >&2
  fi
  exit "$status"
}
trap rollback ERR
compose "$work/docker-compose.rds.yml" up -d --no-build --no-deps --force-recreate backend
ready
curl --fail --silent --show-error --max-time 10 --resolve api.fast-price.com:443:127.0.0.1 https://api.fast-price.com/api/v2/ready >/dev/null
install -m 600 "$work/docker-compose.rds.yml" "$state_dir/compose.yml.new"
mv -f "$state_dir/compose.yml.new" "$state_dir/compose.yml"
trap - ERR
echo "Backend release ${revision} is ready."
