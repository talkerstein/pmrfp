# PMRFP agent operations

Status: set up in dry run. No agent is running, nothing is scheduled, and nothing here can send, publish, spend or change the live site.

## What is in this folder

| File | What it is |
|---|---|
| `BLUEPRINT.md` | The full operating plan (roles, schedules, 90-day order). A proposal, not a description of what runs. |
| `agents/registry.yaml` | The 50 roles: 10 executives and 40 specialists, each in one of five workflows. All off. |
| `AUDIT.md` | What the product already has, with file paths, and where the blueprint and the code disagree. |
| `metrics/BASELINE.md` | The real starting numbers. Mostly unknown today, and it says so. |
| `tasks/p0.json` | The first ten tasks, as task packets. |

## The engine

Code: `src/lib/ops/`. Tests: `npx vitest run src/lib/ops`.

- `registry.ts` reads the roles file and checks it (every role has a boss, a workflow and a job).
- `policy.ts` holds the permission rules.
- `runtime.ts` is the work queue.

It keeps everything in memory. The lasting version needs four database tables, drafted in `deploy/vps/ops-queue.sql` for Dev. They are not applied.

## The rules it enforces

1. An agent may read, draft and test, and only when its task lists that.
2. Anything that touches customers, the live site, money or data needs a person's approval for that exact task, action and content. If the content changes, the approval no longer counts. Approvals run out.
3. Only a person can approve. An agent's approval is refused.
4. An agent can never change its own permissions, approved or not.
5. The same trigger twice makes one task, and the same action twice runs once.
6. One worker holds a task at a time. A run that goes past its time limit is taken back.
7. Retries stop at the task's run budget. After that the task is parked for a person.
8. Work is accepted only by a reviewer who did not do it, and only with every finish line passed and evidence attached.
9. A task waits until the tasks it depends on are accepted.
10. One kill switch stops everything. Only a person can flip it.

Each rule has a test in `src/lib/ops/ops.test.ts`.

## The five workflows

The 50 roles are job descriptions, not 50 running programs. A workflow run picks the roles it needs.

| Workflow | Roles | Covers |
|---|---|---|
| intelligence | CIRO-00, DATA-01 to 07 | Feeds, matching, listing clean-up, awards |
| activation | CXO-00, CS-00, CX-01 to 05, CS-01 to 04 | Sign-up, profiles, recovery, support |
| marketplace | CMO-00, SALES-00, MKT-01 to 05, SALE-01 to 05 | Property managers, RFPs, vendors, referrals |
| engineering_quality | CTO-00, TRUST-00, ENG-01 to 04, TR-01 to 04 | Fixes, tests, security, moderation |
| executive_measurement | CEO-00, CFO-00, CRO-00, FIN-01 to 03, REV-01 to 03 | Scorecard, cost, pricing, approvals |

## Not built yet

- The four tables (needs Dev).
- A screen for approvals and the daily briefing.
- Any scheduled run. None should be added before the tables and the approval screen exist.
- The experiment list.
