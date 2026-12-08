#!/usr/bin/env bash
set -Eeuo pipefail

bucket=$1
revision=$2
expected_sha=$3
portal=$4
[[ $bucket =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ && $revision =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ && $expected_sha =~ ^[a-f0-9]{64}$ ]]
case "$portal" in
  admin) host=admin.fast-price.com ;;
  customer) host=fast-price.com ;;
  *) echo "Invalid portal." >&2; exit 1 ;;
esac

base=/var/www/fast-price-v2
root=/var/www/html
mkdir -p "$base/releases"
work=$(mktemp -d "$base/releases/.incoming.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
aws s3 cp "s3://${bucket}/releases/${revision}/${portal}.tar.gz" "$work/release.tar.gz" --only-show-errors
printf '%s  %s\n' "$expected_sha" "$work/release.tar.gz" | sha256sum --check
mkdir "$work/content"
tar -xzf "$work/release.tar.gz" --no-same-owner -C "$work/content"
test -s "$work/content/index.html"
chmod 755 "$work/content"
release="$base/releases/${portal}-${revision}"
if [[ -e $release ]]; then
  echo "Release already exists; refusing to overwrite it." >&2
  exit 1
fi
mv "$work/content" "$release"

if [[ -L $root ]]; then
  previous=$(readlink -f "$root")
elif [[ -d $root ]]; then
  previous="$base/original-${portal}-${revision}"
  test ! -e "$previous"
  mv "$root" "$previous"
else
  echo "Existing web root not found." >&2
  exit 1
fi
switch_to() {
  local link="$base/.html-link-$$"
  ln -s "$1" "$link"
  mv -Tf "$link" "$root"
}
rollback() {
  local status=$?
  trap - ERR
  echo "Deployment failed; restoring previous web root." >&2
  if ! switch_to "$previous"; then
    echo "Rollback failed; manual intervention required." >&2
  fi
  exit "$status"
}
trap rollback ERR
switch_to "$release"
curl --fail --silent --show-error --max-time 10 --resolve "${host}:443:127.0.0.1" "https://${host}/" -o "$work/served-index.html"
cmp "$release/index.html" "$work/served-index.html"
curl --fail --silent --show-error --max-time 10 --resolve "${host}:443:127.0.0.1" "https://${host}/api/v2/ready" >/dev/null
trap - ERR
echo "${portal} release ${revision} is ready."
