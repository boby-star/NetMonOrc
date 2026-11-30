#!/usr/bin/env bash
# Run from the Controller checkout after building its current production image.
set -euo pipefail
if [[ $# != 2 ]]; then
  echo "Usage: bash pack.sh EXISTING_IMAGE NEW_OUTPUT_DIRECTORY" >&2; exit 2
fi
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
image=$1
out=$2
# Never overwrite a previous bundle, keys or an installation directory.
mkdir -- "$out"
out=$(cd -- "$out" && pwd)
docker image inspect "$image" >/dev/null
cp "$root/install.sh" "$out/"
mkdir "$out/response" "$out/demo"
cp "$root/deployment/response/"{helper.py,netmonorc-response.service,agent.override.yaml} "$out/response/"
cp "$root/examples/security-db-demo/"{app.py,init.sql,monitor.yaml,nmo-db-demo.service,update-agent.sh,README.md} "$out/demo/"
printf '%s\n' "$image" > "$out/image.txt"
git -C "$root" rev-parse HEAD > "$out/source-commit.txt"
docker image inspect "$image" --format '{{.Id}}' > "$out/image-id.txt"
docker save -o "$out/image.tar" "$image"
(cd "$out"; sha256sum install.sh image.tar image.txt image-id.txt source-commit.txt response/* demo/* > SHA256SUMS)
echo "Bundle: $out (contains no TLS keys, installation credentials or source checkout)"
