@AGENTS.md

# PMRFP contribution guardrails

## Keep changes focused

- Read the existing implementation before adding code. Reuse the current routes, data access, UI components and jobs when they fit.
- Make the smallest complete change that addresses the request. Keep related fixes together in one reviewable PR. Leave unrelated redesigns, refactors, dependencies, services and migrations for their own requests.
- Iterate on a feature branch. Use the PR's review and test results to decide when the change is ready to merge. A merge to the default branch can deploy to production, so avoid using that branch for intermediate experiments.
- Run the checks relevant to the changed behavior. Report the exact revision and what you verified. Call out checks that still need a live run.

## Verify scale readiness before merging

- For changes to the home page, tender board, directory, search, sign-in, checkout or shared layouts, trace the normal request through D1, Workers and upstream services. Reuse existing request-level deduplication and shared data reads. Keep the number of queries and network calls bounded as result counts and concurrent traffic grow.
- Use pagination or a bounded batch, fetch only needed fields, and check the query plan for new or changed high-volume D1 queries against a representative data size. Avoid full-table reads and one query per rendered item on high-traffic paths.
- Check signed-out and signed-in caching separately. Shared caches should contain only public data, with keys that account for market, locale and filters where those change the result. Verify refresh and failure behavior. Keep private or account-specific responses out of shared caches.
- Defer nonessential assets and scripts, and keep external calls off the critical rendering path where possible. Compare page weight and response timing with the current implementation when changing how a busy page loads.
- Keep bulk imports in the existing isolated runner. Use bounded concurrency, deadlines and batch sizes. Make writes safe to retry, and verify overlapping runs or partial failures cannot duplicate a payment, email or record.
- For a PR that changes a busy route, shared dependency, write path or scheduled job, include the relevant before-and-after evidence. Use representative data and check cold and warm requests where caching matters. Cover query count or rows read, latency, payload size, or job memory and duration as appropriate. Run load checks outside production. Report the signals to check after rollout and the rollback path. Investigate unexplained regressions before merging.

## Deploy and manage VPS disk space

- Follow the [VPS deployment runbook](deploy/vps/GITHUB.md). The GitHub workflow is the standard web and billing-writer rollout. Reuse its health checks and rollback path. Avoid starting a second deployment for a revision already live.
- Keep release retention enabled. After a healthy deployment, the VPS helper preserves the live release, five rollback builds, releases less than 48 hours old, and releases still referenced by containers, Nginx or Compose.
- Use the runbook's retention helper for PMRFP release cleanup. Hold the deployment lock, preview the candidate list, then apply the cleanup. Leave shared Docker images, build cache and volumes to separate VPS maintenance.
- Keep build output and copied release archives out of Git. Check available disk space before adding large assets or building on the VPS.

## Check production changes and scheduled jobs

- Treat database migrations, runtime flags and customer-facing sends as explicit production changes. Verify the live schema and current flag behavior before following an older rollout note.
- Use the existing systemd schedules and import runner. When investigating an import, compare the systemd result with D1 Feed Health. A caller timeout can be recorded even when the import finishes. Check source status and duplicate-delivery risk before rerunning.
