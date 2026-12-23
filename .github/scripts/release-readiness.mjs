import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const runtimePath = /^(src\/|public\/|workers\/|d1\/|supabase\/migrations\/|deploy\/vps\/|\.github\/(workflows|scripts)\/|(?:package(?:-lock)?\.json|next\.config\.ts)$)/;
const evidenceFields = ["Affected paths", "Before", "After", "Verification", "Rollout and rollback"];
const validSha = /^[a-f0-9]{40}$/;

function verifyEvidence(paths, body) {
  if (!paths.some(path => runtimePath.test(path))) return;
  const visible = (body ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const section = visible.split(/^## Scale readiness\s*$/m)[1]?.split(/^## /m)[0];
  const missing = evidenceFields.filter(field => {
    const value = section?.match(new RegExp(`^[-*] ${field}:([^\\r\\n]*)`, "m"))?.[1].trim();
    return !value || /^(?:n\/?a|none|todo|tbd|pending|not tested)[.!]?$/i.test(value);
  });
  if (missing.length) {
    throw Error(`Complete the Scale readiness section in the PR description. Missing: ${missing.join(", ")}.`);
  }
}

function reviewPullRequest() {
  const { pull_request: pr } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  if (!validSha.test(pr.base.sha) || !validSha.test(pr.head.sha)) throw Error("Invalid pull request revision.");
  const paths = execFileSync("git", ["diff", "--name-only", "-z", "--no-renames", `${pr.base.sha}...${pr.head.sha}`], { encoding: "utf8" }).split("\0");
  verifyEvidence(paths, pr.body);
  console.log("Pull request scale documentation check passed.");
}

function api(path) {
  return JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8" }));
}

function verifyDeployment() {
  const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GITHUB_REF_NAME: branch } = process.env;
  if (!validSha.test(sha)) throw Error("Invalid production revision.");
  const pulls = api(`repos/${repo}/commits/${sha}/pulls?per_page=100`);
  const pr = pulls.find(pull => pull.merged_at && pull.merge_commit_sha === sha &&
    pull.base.ref === branch && pull.base.repo.full_name === repo);
  if (!pr || !validSha.test(pr.head.sha)) {
    throw Error("Production deploys require a merged pull request for the exact revision.");
  }

  const query = new URLSearchParams({ event: "pull_request", head_sha: pr.head.sha, per_page: "100" });
  const { workflow_runs: runs } = api(`repos/${repo}/actions/workflows/production-readiness.yml/runs?${query}`);
  // GitHub can return runs created in the same second out of run-number order.
  const [run] = runs.toSorted((a, b) => b.run_number - a.run_number);
  if (run?.head_sha !== pr.head.sha || run.status !== "completed" || run.conclusion !== "success") {
    throw Error(`The latest PMRFP release readiness run must pass for PR #${pr.number} before deploying.`);
  }
  console.log(`Production revision came from PR #${pr.number} with a passing readiness run.`);
}

try {
  if (process.argv[2] === "pr") reviewPullRequest();
  else if (process.argv[2] === "deploy") verifyDeployment();
  else throw Error("Specify pr or deploy.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
