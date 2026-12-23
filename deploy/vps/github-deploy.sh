#!/usr/bin/env bash
set -euo pipefail

base=/opt/pmrfp/canonical
releases="$base/releases"
compose="$base/canonical-google-rehearsal.compose.yaml"
service=pmrfp-native-auth-candidate-1
writer=pmrfp-stripe-d1-writer-writer-1
writer_compose="$base/stripe-d1-writer.compose.yaml"

release_of() {
  docker inspect --format '{{range .Mounts}}{{if eq .Destination "/app"}}{{.Source}}{{end}}{{end}}' "$1"
}

writer_ready() {
  for attempt in {1..20}; do
    if docker exec "$1" node -e 'fetch("http://127.0.0.1:4322/api/stripe/webhook",{signal:AbortSignal.timeout(4000)}).then(async r=>process.exit(r.ok&&(await r.json()).ready===true?0:1)).catch(()=>process.exit(1))'; then
      return 0
    fi
    [[ "$attempt" -lt 20 ]] || return 1
    sleep 2
  done
}

deploy_writer() {
  PMRFP_NATIVE_RELEASE="$1" docker compose -f "$writer_compose" up -d --no-deps writer &&
    writer_ready "$writer" && [[ "$(release_of "$writer")" == "$1" ]]
}

if [[ ! ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ (main|master)\ ([a-f0-9]{40})$ ]]; then
  echo 'Expected a deployment command for a production branch.' >&2
  exit 2
fi
branch=${BASH_REMATCH[1]}
revision=${BASH_REMATCH[2]}

exec 9>"$base/.github-deploy.lock"
flock -w 300 9
github_head=$(timeout 20 git ls-remote --symref https://github.com/talkerstein/pmrfp.git HEAD)
default_ref=$(awk '$1=="ref:" && $3=="HEAD" { print $2 }' <<< "$github_head")
default_sha=$(awk '$2=="HEAD" && $1!="ref:" { print $1 }' <<< "$github_head")
[[ "$default_ref" == "refs/heads/$branch" && "$default_sha" == "$revision" ]] || {
  echo 'Deployment is no longer the GitHub default branch head.' >&2
  exit 1
}

previous=$(release_of "$service")
previous_writer=$(release_of "$writer")
[[ "$previous" == "$releases/"* && -f "$previous/server.js" ]]
[[ "$previous_writer" == "$releases/"* && -f "$previous_writer/server.js" ]]
if [[ "$previous" == "$releases/gh-$revision-"* ]]; then
  if [[ "$previous_writer" != "$previous" ]] && ! deploy_writer "$previous"; then
    deploy_writer "$previous_writer"
    exit 1
  fi
  writer_ready "$writer"
  echo "Release $revision is already deployed to the site and billing writer."
  exit 0
fi
[[ $(df -Pm "$releases" | awk 'NR==2 {print $4}') -ge 1200 ]] || {
  echo 'At least 1.2 GB of free space is needed for a new release.' >&2
  exit 1
}

release=$(mktemp -d "$releases/gh-$revision-XXXXXX")
candidate="pmrfp-gh-check-${revision:0:12}"
writer_candidate="pmrfp-gh-writer-check-${revision:0:12}"
remove_candidate() {
  docker rm -f "$candidate" >/dev/null 2>&1 || true
}
cleanup() {
  remove_candidate
  docker rm -f "$writer_candidate" >/dev/null 2>&1 || true
  local active active_writer
  active=$(release_of "$service") || return 0
  active_writer=$(release_of "$writer") || return 0
  if [[ "$active" != "$release" && "$active_writer" != "$release" ]]; then
    rm -rf -- "$release"
  fi
}
trap cleanup EXIT
chmod 755 "$release"
chown nobody "$release"
timeout 240 runuser -u nobody -- tar -xzf - --no-same-owner --no-same-permissions -C "$release"
chown -hR root:root "$release"
mkdir -p "$release/.next/cache"
[[ -f "$release/server.js" && -d "$release/.next/static" && -d "$release/public" ]]

deploy() {
  PMRFP_NATIVE_RELEASE="$1" docker compose -f "$compose" up -d --no-deps --wait --wait-timeout 75 candidate
}
PMRFP_NATIVE_RELEASE="$release" docker compose -f "$compose" run --no-deps -d --name "$candidate" candidate
for attempt in {1..20}; do
  if docker exec "$candidate" node -e 'fetch("http://127.0.0.1:4323/sign-in",{signal:AbortSignal.timeout(4000),headers:{host:"pmrfp.com","x-forwarded-proto":"https","x-forwarded-host":"pmrfp.com","x-forwarded-port":"443"}}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then
    break
  fi
  [[ "$attempt" -lt 20 ]] || exit 1
  sleep 2
done
remove_candidate
PMRFP_NATIVE_RELEASE="$release" docker compose -f "$writer_compose" run --no-deps -d --name "$writer_candidate" writer
writer_ready "$writer_candidate"
docker rm -f "$writer_candidate" >/dev/null

if ! deploy "$release" || ! curl --fail --silent --show-error --retry 3 --max-time 10 https://pmrfp.com/sign-in -o /dev/null; then
  echo "Health check failed. Restoring $previous." >&2
  deploy "$previous"
  exit 1
fi
if ! deploy_writer "$release"; then
  echo "Billing writer health check failed. Restoring both previous releases." >&2
  rollback_failed=0
  deploy_writer "$previous_writer" || rollback_failed=1
  deploy "$previous" || rollback_failed=1
  if [[ "$rollback_failed" == 1 ]]; then echo "Production rollback needs intervention." >&2; fi
  exit 1
fi
[[ "$(release_of "$service")" == "$release" ]]
printf 'Deployed %s to the site and billing writer\n' "$revision"

# Retention is maintenance. A failure here leaves the healthy deployment live.
if ! /usr/local/sbin/pmrfp-prune-github-releases --apply; then
  echo 'Warning: PMRFP release retention failed. Review the VPS before retrying cleanup.' >&2
fi
