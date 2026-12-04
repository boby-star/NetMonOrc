#!/usr/bin/env bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Run with sudo' >&2; exit 2; }
role=${1:-}
case "$role" in
  master|target) [[ $# == 1 ]] || exit 2; suffix=$role ;;
  proxy) [[ $# == 2 && "$2" =~ ^(office|server)$ ]] || { echo 'Use: setup.sh proxy office|server' >&2; exit 2; }; suffix=proxy-$2 ;;
  *) echo 'Usage: sudo bash setup.sh master|target|proxy office|proxy server' >&2; exit 2 ;;
esac
src=$(cd -- "$(dirname -- "$0")" && pwd)
dest=/srv/nmo-dos-study/$suffix
project=nmo-dos-$suffix
# Refuse to adopt or overwrite an unmanaged directory.
if [[ -e "$dest" && ! -f "$dest/.nmo-study" ]]; then
  echo "Existing unmanaged directory preserved: $dest" >&2; exit 1
fi
command -v python3 >/dev/null
docker compose version >/dev/null
install -d -m 0755 "$dest"
printf '%s\n' "$project" > "$dest/.nmo-study"
exec 9>"$dest/.setup.lock"
flock -n 9 || { echo 'Setup is already running' >&2; exit 1; }
install -m 0644 "$src/$role.compose.yaml" "$dest/compose.yaml"
if [[ ! -e "$dest/compose.env" ]]; then
  (umask 077
   case "$role" in
     master) python3 -c 'import secrets; print("DB_PASSWORD="+secrets.token_hex(24))' > "$dest/compose.env" ;;
     proxy)
       { printf 'PROXY_NAME=%s\nPSK_IDENTITY=nmo-dos-%s\n' "$2" "$2"
         python3 -c 'import secrets; print("PSK="+secrets.token_hex(32))'
       } > "$dest/compose.env" ;;
     target) : > "$dest/compose.env" ;;
   esac)
fi
if [[ $role == target ]]; then
  install -m 0644 "$src/app.py" "$dest/app.py"
  install -m 0755 "$src/impact.sh" "$dest/impact.sh"
  install -d -m 0755 "$dest/control"
  [[ -e "$dest/control/mode" ]] || printf 'normal\n' > "$dest/control/mode"
  chmod 0644 "$dest/control/mode"
fi
docker compose -p "$project" --env-file "$dest/compose.env" -f "$dest/compose.yaml" config --quiet
docker compose -p "$project" --env-file "$dest/compose.env" -f "$dest/compose.yaml" up -d
# Persist image IDs/digests, without exporting resolved Compose credentials.
ids=$(docker compose -p "$project" --env-file "$dest/compose.env" -f "$dest/compose.yaml" images -q)
if [[ -n "$ids" ]]; then
  docker image inspect --format '{{.Id}} {{json .RepoTags}} {{json .RepoDigests}}' $ids > "$dest/images.txt"
fi
printf 'Project: %s\nDirectory: %s\n' "$project" "$dest"
[[ $role != proxy ]] || echo "Read PSK_IDENTITY and PSK locally with: sudo cat $dest/compose.env (do not publish the key)."
