import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * Seven deploys between Nov 27 and Dec 22, 2026 built fine and then stopped at
 * "ssh: connect to host ... Connection timed out". Nothing tried again, so the
 * site stayed on the old version until somebody re-ran the deploy (almost four
 * hours on Dec 20). Here ssh and git are stand-ins on the PATH; the script is real.
 */
const SHA = "a".repeat(40);
const NEWER = "b".repeat(40);
let dir = "";

const stub = (name: string, body: string) => {
  writeFileSync(join(dir, name), `#!/usr/bin/env bash\ncd "$FAKE_DIR"\n${body}\n`);
  chmodSync(join(dir, name), 0o755);
};
const lines = (name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").split("\n").filter(Boolean) : []);

/** `answers`: what the server does on each knock, in order; the last one repeats. */
const send = (answers: string[], env: Record<string, string> = {}, head = SHA) => {
  writeFileSync(join(dir, "answers"), `${answers.join("\n")}\n`);
  writeFileSync(join(dir, "head"), head);
  const r = spawnSync("bash", ["deploy/vps/send-release.sh"], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
      FAKE_DIR: dir, RUNNER_TEMP: dir, GITHUB_OUTPUT: join(dir, "output"),
      GITHUB_REF_NAME: "master", GITHUB_SHA: SHA,
      SSH_KEY: "test-key", SSH_HOST: "vps.test", SSH_HOST_KEY: "vps.test ssh-ed25519 test",
      TRIES: "3", WAIT: "0", LAST_MACHINE: "no",
      ...env,
    },
  });
  return { status: r.status, log: `${r.stdout}${r.stderr}`, knocks: lines("knocks"), output: lines("output") };
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "deploy-retry-"));
  writeFileSync(join(dir, "pmrfp-release.tar.gz"), "the release");
  stub("ssh", `
got=$(cat)
echo "\${@: -1} <$got>" >> knocks
n=$(wc -l < knocks); last=$(wc -l < answers); [ "$n" -gt "$last" ] && n=$last
case "$(sed -n "\${n}p" answers)" in
  ok) echo "Deployed ${SHA} to the site and billing writer" ;;
  silent) echo "ssh: connect to host vps.test port 22: Connection timed out" >&2; exit 255 ;;
  dropped) echo "candidate started" >&2; echo "client_loop: send disconnect: Broken pipe" >&2; exit 255 ;;
  refused) echo "Deployment is no longer the GitHub default branch head." >&2; exit 1 ;;
esac`);
  stub("git", `[ "$(cat head)" = offline ] && exit 128\nprintf '%s\\trefs/heads/master\\n' "$(cat head)"`);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("sending a release to the server", { timeout: 30_000 }, () => {
  it("sends it once when the server answers", () => {
    const r = send(["ok"]);
    expect(r.status, r.log).toBe(0);
    expect(r.knocks).toEqual([`deploy master ${SHA} <the release>`]);
    expect(r.output).toEqual(["reached=yes"]);
  });

  it("knocks again when nobody answers, with the whole release each time", () => {
    const r = send(["silent", "silent", "ok"]);
    expect(r.status, r.log).toBe(0);
    expect(r.knocks).toEqual(Array(3).fill(`deploy master ${SHA} <the release>`));
    expect(r.output).toEqual(["reached=yes"]);
  });

  it("hands over to a fresh machine when this one never gets through", () => {
    const r = send(["silent"]);
    expect(r.knocks).toHaveLength(3);
    expect(r.status, r.log).toBe(0);
    expect(r.output).toEqual(["reached=no"]);
    expect(r.log).toContain("::warning::");
  });

  it("fails, and says the old version is still up, when the last machine never gets through", () => {
    const r = send(["silent"], { LAST_MACHINE: "yes" });
    expect(r.knocks).toHaveLength(3);
    expect(r.status).toBe(1);
    expect(r.log).toMatch(/::error::.*previous version/);
  });

  it("never repeats a deploy that had started", () => {
    for (const [answer, status] of [["dropped", 255], ["refused", 1]] as const) {
      rmSync(join(dir, "knocks"), { force: true });
      rmSync(join(dir, "output"), { force: true });
      const r = send([answer, "ok"]);
      expect(r.status, answer).toBe(status);
      expect(r.knocks, answer).toHaveLength(1);
      expect(r.output, answer).not.toContain("reached=no");
    }
  });

  it("stops knocking once a newer merge is waiting", () => {
    const r = send(["silent"], {}, NEWER);
    expect(r.status).toBe(1);
    expect(r.knocks).toHaveLength(1);
    expect(r.output).not.toContain("reached=no");
    expect(r.log).toContain("newer merge");
  });

  it("keeps knocking when GitHub can't say what is newest", () => {
    const r = send(["silent", "ok"], {}, "offline");
    expect(r.status, r.log).toBe(0);
    expect(r.knocks).toHaveLength(2);
  });

  it("refuses to start without its three secrets", () => {
    for (const name of ["SSH_KEY", "SSH_HOST", "SSH_HOST_KEY"]) {
      const r = send(["ok"], { [name]: "" });
      expect(r.status, name).not.toBe(0);
      expect(r.knocks, name).toHaveLength(0);
    }
  });

  it("leaves no key behind and never prints it", () => {
    const r = send(["silent", "ok"], { TMPDIR: dir });
    expect(r.log).not.toContain("test-key");
    expect(spawnSync("bash", ["-c", `grep -rl test-key "$FAKE_DIR"`], { env: { ...process.env, FAKE_DIR: dir }, encoding: "utf8" }).stdout).toBe("");
  });
});

describe("the deploy workflow", () => {
  const wf = readFileSync(".github/workflows/deploy-vps.yml", "utf8").replaceAll("\r\n", "\n");
  const split = wf.indexOf("\n  deploy-again:\n");
  const first = wf.slice(wf.indexOf("\n  deploy:\n"), split);
  const again = wf.slice(split);
  const num = (job: string, key: string) => Number(job.match(new RegExp(`^ +${key}: "?(\\d+)"?$`, "m"))?.[1]);

  it("runs a second machine only when the first never got through", () => {
    expect(split).toBeGreaterThan(-1);
    expect(first).toContain("reached: ${{ steps.send.outputs.reached }}\n");
    expect(first).toContain('LAST_MACHINE: "no"\n');
    expect(again).toContain("needs: deploy\n");
    expect(again).toContain("if: needs.deploy.outputs.reached == 'no'\n");
    expect(again).toContain('LAST_MACHINE: "yes"\n');
  });

  it("gives the second machine the same steps, tests included", () => {
    expect(first).toContain("    steps: &steps\n");
    expect(again.trimEnd().endsWith("\n    steps: *steps")).toBe(true);
    expect(first).toContain("- run: npm test\n");
    expect(first).toMatch(/id: send\n[\s\S]*run: bash deploy\/vps\/send-release\.sh/);
  });

  it("never passes the build between machines: it holds the form key and this repository is public", () => {
    expect(wf).not.toMatch(/uses:.*artifact/);
  });

  it("leaves time for every knock before GitHub stops the job", () => {
    // A build and its tests take 6 to 9 minutes; each unanswered knock is 15 seconds plus the wait.
    for (const job of [first, again]) {
      const knocking = (num(job, "TRIES") * (15 + num(job, "WAIT"))) / 60;
      expect(knocking).toBeGreaterThan(1);
      expect(knocking + 12).toBeLessThan(num(job, "timeout-minutes"));
    }
  });

  it("still runs one deploy at a time and can only read the repository", () => {
    expect(wf).toContain("concurrency:\n  group: pmrfp-production-vps\n  cancel-in-progress: false\n");
    expect(wf).toContain("permissions:\n  contents: read\n\n");
  });
});
