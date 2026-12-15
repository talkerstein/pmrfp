#!/usr/bin/env bash
set -euo pipefail

# Scheduled bulk imports use the current production release and credentials.
# The worker has its own memory limit and binds only to its own loopback.
base=/opt/pmrfp/canonical
container=$1
runner=$2
route=$3

exec 9>"$base/.import-cron.lock"
flock -w 600 9
release=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/app"}}{{.Source}}{{end}}{{end}}' "$container")
[[ "$release" == "$base/releases/"* && -f "$release/server.js" ]]

PMRFP_NATIVE_RELEASE="$release" docker compose -f "$base/canonical-google-rehearsal.compose.yaml" -f - \
  run --rm --no-deps --interactive=false -T -e HOSTNAME=127.0.0.1 --entrypoint /bin/sh candidate -ec '
    node server.js &
    server_pid=$!
    trap "kill $server_pid 2>/dev/null || true; wait $server_pid 2>/dev/null || true" EXIT
    trap "exit 143" TERM INT
    node -e "
      const net = require(\"node:net\");
      const listenReady = () => new Promise(resolve => {
        const socket = net.connect(Number(process.env.PORT), \"127.0.0.1\");
        socket.once(\"connect\", () => { socket.destroy(); resolve(true); });
        socket.once(\"error\", () => resolve(false));
        socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
      });
      (async () => {
        for (let attempt = 0; attempt < 40; attempt++) {
          if (await listenReady()) return;
          await new Promise(resolve => setTimeout(resolve, 500));
        }
        throw Error(\"PMRFP import worker did not become ready\");
      })().catch(error => { console.error(error.message); process.exitCode = 1; });
    "
    result=0
    node -e "$1" "$2" || result=$?
    if [ -r /sys/fs/cgroup/memory.peak ]; then
      printf "PMRFP import container peak memory bytes: "
      cat /sys/fs/cgroup/memory.peak
    fi
    exit "$result"
  ' pmrfp-import "$runner" "$route" <<< 'services: {candidate: {healthcheck: {disable: true}}}'
