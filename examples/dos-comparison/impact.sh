#!/usr/bin/env bash
# Only modifies the network namespace of this study's target container.
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Run with sudo' >&2; exit 2; }
mode=${1:-}
seconds=${2:-60}
[[ $mode =~ ^(normal|partial|network|service)$ && $seconds =~ ^[0-9]+$ ]] || { echo 'Usage: impact.sh normal|partial|network|service [seconds: 5..120]' >&2; exit 2; }
[[ ${#seconds} -le 3 ]] && ((10#$seconds >= 5 && 10#$seconds <= 120)) || exit 2
dest=/srv/nmo-dos-study/target
[[ -f "$dest/.nmo-study" ]] || { echo 'Owned study target installation required' >&2; exit 1; }
exec 9>"$dest/.impact.lock"
flock -n 9 || { echo 'Another impact is active; wait for its automatic recovery' >&2; exit 1; }
[[ $(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' nmo-dos-target) == nmo-dos-target ]] || exit 1
[[ $(docker inspect -f '{{.HostConfig.NetworkMode}}' nmo-dos-target) != host ]] || { echo 'Refusing host namespace' >&2; exit 1; }
pid=$(docker inspect -f '{{.State.Pid}}' nmo-dos-target)
[[ $pid =~ ^[0-9]+$ && $pid -gt 1 ]] || exit 1
[[ $(readlink /proc/1/ns/net) != "$(readlink "/proc/$pid/ns/net")" ]] || { echo 'Refusing host namespace' >&2; exit 1; }
net() { nsenter -t "$pid" -n -- "$@"; }
reset() {
  printf 'normal\n' > "$dest/control/mode"
  net tc qdisc del dev eth0 root 2>/dev/null || true
  printf '%s recovery\n' "$(date -u +%FT%TZ)"
}
if [[ $mode == normal ]]; then reset; exit; fi
# No loss of a pre-existing shaping policy: require the initial private interface state.
net tc -j qdisc show dev eth0 | python3 -c 'import json,sys; q=json.load(sys.stdin); sys.exit(0 if all(x["kind"]=="noqueue" for x in q) else "Existing qdisc preserved; run normal explicitly first")'
trap reset EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
case "$mode" in
  service) printf '503\n' > "$dest/control/mode" ;;
  network) net tc qdisc add dev eth0 root netem delay 4000ms ;;
  partial)
    net tc qdisc add dev eth0 root handle 1: prio bands 3 priomap 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0
    net tc qdisc add dev eth0 parent 1:3 handle 30: netem delay 4000ms
    net tc filter add dev eth0 protocol ip parent 1: prio 1 u32 match ip dst 188.137.254.31/32 flowid 1:3
    ;;
esac
printf '%s impact=%s duration=%ss\n' "$(date -u +%FT%TZ)" "$mode" "$seconds"
# Bounded command on the user's stand; a timed service also recovers after SSH disconnect.
sleep "$seconds"
