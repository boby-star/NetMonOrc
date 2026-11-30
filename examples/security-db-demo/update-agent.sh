#!/usr/bin/env bash
# Works from the copied bundle. Does not need Git, Go or Node on the Agent.
set -euo pipefail
if [[ $# != 2 || ! "$2" =~ ^(ge|nl)$ ]]; then
  echo "Usage: sudo bash demo/update-agent.sh EXISTING_INSTALL_DIRECTORY ge|nl" >&2; exit 2
fi
[[ $EUID == 0 ]] || { echo 'Run with sudo' >&2; exit 2; }
bundle=$(cd -- "$(dirname -- "$0")/.." && pwd)
cd "$bundle"
sha256sum --check --strict SHA256SUMS
install_dir=$1
role=$2
# Read only the CIDR list: do not source credentials or print the full state.
cidrs=$(python3 - "$install_dir/installation.json" <<'PY'
import ipaddress, json, sys
with open(sys.argv[1]) as f:
    state = json.load(f)
if state.get('role') != 'agent' or state.get('version') != 1:
    raise SystemExit('An existing managed Agent installation is required')
values = state['env']['NMO_ALLOW_CIDRS'].split(',')
values.append('188.137.224.35/32')
print(','.join(dict.fromkeys(str(ipaddress.ip_network(x, strict=False)) for x in values)))
PY
)
image=$(cat image.txt)
args=(agent --install-dir "$install_dir" --action update --image "$image"
      --image-archive "$bundle/image.tar" --allow-cidrs "$cidrs")
if [[ $role == nl ]]; then
  [[ -S /run/netmonorc-response/helper.sock ]] || { echo 'Start the response helper on NL first' >&2; exit 1; }
  # An unrelated existing overlay may contain user settings. Never replace it silently.
  if [[ -e "$install_dir/compose.override.yaml" ]] && ! cmp -s "$install_dir/compose.override.yaml" response/agent.override.yaml; then
    echo 'Existing custom Compose overlay preserved. Merge response/agent.override.yaml into it and use install.sh directly.' >&2
    exit 1
  fi
  args+=(--compose-override "$bundle/response/agent.override.yaml")
fi
bash ./install.sh "${args[@]}"
