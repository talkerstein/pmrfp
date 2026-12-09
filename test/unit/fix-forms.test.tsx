// @vitest-environment jsdom
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { I18nProvider } from "@/i18n/provider";
import { checkActionKey } from "../../deploy/vps/check-action-key.mjs";
import PageError from "@/app/[lang]/error";

/**
 * Dec 8, 2026: about six deploys in an hour, and every deploy renamed every
 * form action, so forms opened before a deploy (a supplier sign-up, admin
 * taps) could not save after it and showed Next's bare "Application error".
 * The deploy now builds with one fixed key, and a stale form says what
 * happened and offers a reload.
 */
afterEach(cleanup);

const key = (bytes: number) => randomBytes(bytes).toString("base64");

describe("the fixed form key", () => {
  it("accepts base64 of 16, 24 or 32 bytes", () => {
    for (const n of [16, 24, 32]) expect(checkActionKey(key(n))).toEqual({ ok: true });
  });

  it("builds as before, with a warning, when the key is not set", () => {
    for (const v of [undefined, "", "  "]) {
      const r = checkActionKey(v);
      expect(r.ok).toBe(true);
      expect("warning" in r && r.warning).toMatch(/not set/);
    }
  });

  it("stops the deploy on a key that would break every form", () => {
    for (const bad of [key(20), "not base64!", `${key(32)}\n`, ` ${key(32)}`, "QUJD"]) {
      expect(checkActionKey(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it("the deploy step exits 1 on a bad key and 0 on a good one", () => {
    const run = (v: string) => spawnSync(process.execPath, ["deploy/vps/check-action-key.mjs"], { env: { ...process.env, PMRFP_SERVER_ACTIONS_KEY: v }, encoding: "utf8" });
    const bad = run(key(20));
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain("::error::");
    expect(run(key(32)).status).toBe(0);
    expect(run("").stdout).toContain("::warning::");
  });

  it("the production build gets the key, checked first", () => {
    const wf = readFileSync(".github/workflows/deploy-vps.yml", "utf8");
    const test = wf.indexOf("- run: npm test");
    const check = wf.indexOf("run: node deploy/vps/check-action-key.mjs");
    const build = wf.indexOf("- run: npm run build");
    expect(test).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(test);
    expect(build).toBeGreaterThan(check);
    const buildEnv = wf.slice(build, wf.indexOf("- name:", build));
    expect(buildEnv).toContain("NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: ${{ secrets.PMRFP_SERVER_ACTIONS_KEY }}");
    expect(wf.slice(check - 200, check)).toContain("PMRFP_SERVER_ACTIONS_KEY: ${{ secrets.PMRFP_SERVER_ACTIONS_KEY }}");
  });
});

describe("the page a visitor sees when something breaks", () => {
  it("a form sent after a deploy says so and offers a reload, not a retry", () => {
    const retry = vi.fn();
    render(<PageError error={new UnrecognizedActionError('Server Action "abc" was not found on the server.')} retry={retry} />);
    expect(screen.getByRole("heading").textContent).toBe("This page was updated while you had it open");
    expect(screen.getByText(/could not be saved/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("any other error gets the plain message, a retry and a reload", () => {
    const retry = vi.fn();
    render(<PageError error={new Error("boom")} retry={retry} />);
    expect(screen.getByRole("heading").textContent).toBe("Something went wrong on this page");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeTruthy();
  });

  it("speaks the page's language", () => {
    render(
      <I18nProvider lang="fr" messages={{} as never}>
        <PageError error={new UnrecognizedActionError("x")} retry={() => {}} />
      </I18nProvider>,
    );
    expect(screen.getByRole("heading").textContent).toBe("Cette page a été mise à jour pendant que vous l'aviez ouverte");
    expect(screen.getByRole("button", { name: "Recharger la page" })).toBeTruthy();
  });
});
