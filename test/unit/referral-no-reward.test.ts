/**
 * Referral rewards are OFF (owner decision, Dec 15, 2026). No page, form or
 * email may promise a referral cash reward, a finder's fee, "earn up to",
 * payout timing or e-transfer / Interac payouts, in English, French or Spanish.
 *
 * Walks every string of every message namespace in all three languages, plus
 * the two server files that hold hard-coded referral copy.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getDictionary } from "@/i18n/dictionaries";
import miscClient from "@/i18n/messages/miscClient";
import { FOOTER_COLS, REFERRAL } from "@/lib/site";

const LANGS = ["en", "fr", "es"] as const;

const REWARD =
  /\$\s?75\b|\b75\s?\$|finder.?s fee|prime d.apporteur|prime de recommandation|comisi[oó]n por referido|comisi[oó]n por recomendaci|earn up to|gagnez jusqu|gane hasta|\bInterac\b|e-transfer/i;

/** Every string in a message tree, with its dotted path. */
function strings(node: unknown, path: string, out: [string, string][] = []): [string, string][] {
  if (typeof node === "string") out.push([path, node]);
  else if (Array.isArray(node)) node.forEach((v, i) => strings(v, `${path}[${i}]`, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) strings(v, path ? `${path}.${k}` : k, out);
  }
  return out;
}

const source = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe("referral rewards are off: no copy promises money", () => {
  for (const lang of LANGS) {
    const all = strings(getDictionary(lang), "");

    it(`${lang}: no message string promises a referral reward`, () => {
      expect(all.length).toBeGreaterThan(1000);
      const hits = all.filter(([, s]) => REWARD.test(s)).map(([p, s]) => `${p}: ${s}`);
      expect(hits).toEqual([]);
    });

    it(`${lang}: no message string still has a {fee} or {feeMonthly} placeholder`, () => {
      const hits = all.filter(([, s]) => s.includes("{fee}") || s.includes("{feeMonthly}")).map(([p]) => p);
      expect(hits).toEqual([]);
    });
  }

  it("the referral config carries no fee numbers, and its English copy promises none", () => {
    for (const key of ["tradeFee", "tradeFeeMonthly", "monthlyPaymentsRequired", "maxFee"]) {
      expect(REFERRAL).not.toHaveProperty(key);
    }
    expect(REFERRAL.oneLiner).not.toMatch(REWARD);
    expect(REFERRAL.oneLiner).not.toMatch(/\$\s?\d/);
    const labels = FOOTER_COLS.flatMap((c) => c.links.map((l) => l.label));
    expect(labels).toContain("Refer a trade");
    for (const label of labels) expect(label).not.toMatch(REWARD);
  });

  it("the referral emails and the referral actions promise no fee", () => {
    for (const file of ["src/lib/email/send.ts", "src/lib/refer/actions.ts"]) {
      const text = source(file);
      expect(text, file).not.toContain("$75");
      expect(text, file).not.toMatch(/finder(?:'|&apos;|’)?s fee/i);
      expect(text, file).not.toMatch(REWARD);
    }
  });

  it("the trade form's thank-you text matches the action word for word, so it translates", () => {
    expect(source("src/lib/refer/actions.ts")).toContain(`"${miscClient.en.referForm.server.tradeSuccess}"`);
  });
});
