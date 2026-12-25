# PMRFP production deployments

The GitHub default branch drives the [Hostinger deployment workflow](../../.github/workflows/deploy-vps.yml).
Open a pull request against that branch and merge it after review. GitHub
Actions runs the tests, builds the Linux standalone app, and uploads the release
to the VPS. The same workflow can be rerun from the Actions tab.
For local development, use Node 24, run `npm ci` at the repository root, then
run `npm ci --prefix scripts/d1-auth --ignore-scripts` for the D1 auth package.

On the VPS, a dedicated SSH key can only invoke the installed deployment
script. The script confirms that the requested revision is still the default
branch head, checks available disk space, and tests the new container before
switching the live one. It restores the previous release if the replacement
fails its health check.

If the VPS does not answer, [send-release.sh](send-release.sh) tries again every
20 seconds. After 5 tries a second GitHub machine builds the same commit and
tries 16 more times. Only an unanswered connection is retried, never a deploy
that had started. If both machines fail, the site stays on the previous release
and GitHub emails whoever merged. Re-run the workflow from the Actions tab.

Use Hostinger hPanel to reach the VPS or add an individual SSH public key.
The production Compose file lives at
`/opt/pmrfp/canonical/canonical-google-rehearsal.compose.yaml` and the release
directories are under `/opt/pmrfp/canonical/releases/`. The active container's
`/app` mount identifies the running release. The Compose filename is historical.

Production configuration stays on the VPS. The GitHub deployment only needs
the dedicated SSH deployment key, VPS host, and pinned SSH host key as
repository secrets. The workflow does not apply database migrations or change
Cloudflare Workers, R2, Stripe, DNS, or systemd timer configuration. Prepare
compatible D1 schema changes before deploying application code that depends on
them. The older Supabase migration workflow can only be dispatched manually.

## Release retention

Install `deploy/vps/prune-github-releases.py` as
`/usr/local/sbin/pmrfp-prune-github-releases` with mode `0755`. The deployment
script runs it after both services pass readiness, while still holding
`/opt/pmrfp/canonical/.github-deploy.lock`. Retention preserves mounted
releases, releases referenced by the active proxy or Compose files, the
current release symlinks, five rollback builds, and builds newer than 48 hours.

For manual maintenance, acquire the same lock with `flock` and run the
helper without options to preview the list. Add `--measure` for the size
and `--apply` to remove the eligible builds. A retention error does not
roll back a healthy deployment.

## Bulk import jobs

Install `deploy/vps/run-import-cron.sh` as
`/usr/local/sbin/pmrfp-run-import-cron` with mode `0755`. Generate the
systemd services with `deploy/vps/render-cron-units.mjs` and validate them
with `systemd-analyze verify` before replacing installed units and running
`systemctl daemon-reload`. Leave the installed timer schedules in place.

The public and closed tender imports and award-history jobs take turns
running in short-lived containers on the same release as the storefront.
The import server binds only to loopback inside its container. Systemd
journals record the peak container memory and failed source keys. The
storefront and each import container have their own 2.5 GiB memory limit.
