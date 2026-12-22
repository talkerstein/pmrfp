#!/usr/bin/env bash
# Sends the built release to the VPS, and knocks again when the VPS does not answer.
#
# Seven deploys between Nov 27 and Dec 22, 2026 stopped at "ssh: connect to host ...
# timed out" after a single 15-second try, and the site stayed on the old version until
# somebody re-ran them. Only that case is tried again: once a connection was made the
# server may have started the deploy, so any other ending is final.
#
# TRIES         knocks before this machine gives up
# WAIT          seconds between knocks
# LAST_MACHINE  "no": a fresh machine takes over (reached=no). "yes": give up and fail.
set -euo pipefail
: "${SSH_KEY:?Missing VPS deployment key}" "${SSH_HOST:?Missing VPS host}" "${SSH_HOST_KEY:?Missing VPS host key}"

ssh_state=$(mktemp -d)
trap 'rm -rf "$ssh_state"' EXIT
chmod 700 "$ssh_state"
printf '%s\n' "$SSH_KEY" > "$ssh_state/key"
printf '%s\n' "$SSH_HOST_KEY" > "$ssh_state/known_hosts"
chmod 600 "$ssh_state/key" "$ssh_state/known_hosts"

for ((try = 1; ; try++)); do
  ssh -T -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
    -o ConnectTimeout=15 -o ServerAliveInterval=15 -o UserKnownHostsFile="$ssh_state/known_hosts" \
    -i "$ssh_state/key" "root@$SSH_HOST" "deploy $GITHUB_REF_NAME $GITHUB_SHA" \
    < "$RUNNER_TEMP/pmrfp-release.tar.gz" 2>&1 | tee "$ssh_state/log" && status=0 || status=${PIPESTATUS[0]}

  if [[ "$status" != 255 ]] || ! grep -q '^ssh: connect to host ' "$ssh_state/log"; then
    echo "reached=yes" >> "$GITHUB_OUTPUT"
    exit "$status"
  fi

  # The server takes only the newest merge, and that one is queued behind this deploy.
  newest=$(GIT_TERMINAL_PROMPT=0 timeout 20 git ls-remote origin "refs/heads/$GITHUB_REF_NAME" | cut -f1) || newest=
  if [[ -n "$newest" && "$newest" != "$GITHUB_SHA" ]]; then
    echo "::error::The server did not answer, and a newer merge is waiting. That one goes live instead."
    exit 1
  fi

  [[ "$try" -lt "$TRIES" ]] || break
  echo "No answer from the server (try $try of $TRIES). Trying again in $WAIT seconds."
  sleep "$WAIT"
done

if [[ "$LAST_MACHINE" == yes ]]; then
  echo "::error::The server did not answer $TRIES times. The site is still on the previous version. Re-run this deploy from the Actions tab."
  exit 1
fi
echo "reached=no" >> "$GITHUB_OUTPUT"
echo "::warning::The server did not answer this machine $TRIES times. A fresh machine takes over."
