@AGENTS.md

# PMRFP contribution guardrails

## Keep changes focused

- Read the existing implementation before adding code. Reuse the current routes, data access, UI components and jobs when they fit.
- Make the smallest complete change that addresses the request. Keep related fixes together in one reviewable PR. Leave unrelated redesigns, refactors, dependencies, services and migrations for their own requests.
- Iterate on a feature branch. Use the PR's review and test results to decide when the change is ready to merge. A merge to the default branch can deploy to production, so avoid using that branch for intermediate experiments.
- Run the checks relevant to the changed behavior. Report the exact revision and what you verified. Call out checks that still need a live run.

## Deploy and manage VPS disk space

- Follow the [VPS deployment runbook](deploy/vps/GITHUB.md). The GitHub workflow is the standard web and billing-writer rollout. Reuse its health checks and rollback path. Avoid starting a second deployment for a revision already live.
- Keep release retention enabled. After a healthy deployment, the VPS helper preserves the live release, five rollback builds, releases less than 48 hours old, and releases still referenced by containers, Nginx or Compose.
- Use the runbook's retention helper for PMRFP release cleanup. Hold the deployment lock, preview the candidate list, then apply the cleanup. Leave shared Docker images, build cache and volumes to separate VPS maintenance.
- Keep build output and copied release archives out of Git. Check available disk space before adding large assets or building on the VPS.

## Check production changes and scheduled jobs

- Treat database migrations, runtime flags and customer-facing sends as explicit production changes. Verify the live schema and current flag behavior before following an older rollout note.
- Use the existing systemd schedules and import runner. When investigating an import, compare the systemd result with D1 Feed Health. A caller timeout can be recorded even when the import finishes. Check source status and duplicate-delivery risk before rerunning.
