import { afterEach, describe, expect, it } from "vitest";
import { collabUnsubscribeUrl, collaboratorEmail, emailCopy, verifyCollabUnsubscribe } from "@/lib/collaborators/email";
import { DIGEST_ADDRESS, DIGEST_SENDER } from "@/lib/digest/config";

const ID = "00000000-0000-4000-8000-0000000000e1";
const base = {
  kind: "existing" as const,
  projectTitle: "Harbour Tower lobby",
  ownerName: "Bright Electric",
  inviterName: "Dana Roy",
  role: "Millwork",
  targetName: "Oak Joinery",
};

// House rule for outgoing email: no guillemets, middle dots, ellipses, en or em dashes, or emoji.
const FORBIDDEN = /[«»·…–—]|\p{Extended_Pictographic}/u;

afterEach(() => {
  delete process.env.UNSUBSCRIBE_SECRET;
});

describe("collaborator email", () => {
  it("names who tagged whom, on what, as what, with the link", () => {
    const e = collaboratorEmail(base, "https://pmrfp.com/collaborations/tok", "https://pmrfp.com/u", "en");
    expect(e.subject).toBe("Bright Electric tagged you on a project on PMRFP");
    for (const part of [e.text, e.html]) {
      expect(part).toContain("Dana Roy (Bright Electric) added Oak Joinery");
      expect(part).toContain("Harbour Tower lobby");
      expect(part).toContain("Millwork");
      expect(part).toContain("https://pmrfp.com/collaborations/tok");
    }
  });

  it("carries the CASL footer: why, sender, mailing address, contact and unsubscribe", () => {
    const e = collaboratorEmail(base, "https://pmrfp.com/c/t", "https://pmrfp.com/api/email/collaborator-unsubscribe?c=x&t=y", "en");
    for (const part of [e.text, e.html]) {
      expect(part).toContain(DIGEST_SENDER);
      expect(part).toContain(DIGEST_ADDRESS);
      expect(part).toContain("info@pmrfp.com");
      expect(part).toContain("Unsubscribe from PMRFP emails");
      expect(part).toContain("tagged your company");
    }
    expect(e.html).toContain("collaborator-unsubscribe?c=x&amp;t=y");
    // No secret configured: the manual opt-out line instead of a link.
    const manual = collaboratorEmail(base, "https://pmrfp.com/c/t", null, "en");
    expect(manual.text).toContain('reply with "unsubscribe"');
  });

  it("explains PMRFP to a business that has not joined", () => {
    const e = collaboratorEmail({ ...base, kind: "email", targetName: "Oak Joinery" }, "https://pmrfp.com/c/t", null, "en");
    expect(e.text).toContain("free company profile");
    expect(e.text).toContain("Nothing is shown in public until you confirm");
  });

  it("has no forbidden characters in any language", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      for (const kind of ["existing", "email"] as const) {
        const e = collaboratorEmail({ ...base, kind }, "https://pmrfp.com/c/t", "https://pmrfp.com/u", lang);
        expect(FORBIDDEN.test(e.subject + e.text + e.html), `${lang} ${kind}`).toBe(false);
      }
      const copy = emailCopy(lang);
      expect(FORBIDDEN.test(JSON.stringify({ ...copy, subject: copy.subject("X"), footerWhy: copy.footerWhy("X") }))).toBe(false);
    }
    // The guard itself can fail: an em dash is caught.
    expect(FORBIDDEN.test("Bright Electric — tagged")).toBe(true);
  });

  it("escapes what members typed", () => {
    const e = collaboratorEmail({ ...base, projectTitle: "<script>x</script>" }, "https://pmrfp.com/c/t", null, "en");
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
  });

  it("signs unsubscribe links per tag", () => {
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(collabUnsubscribeUrl("https://pmrfp.com", ID)).toBeNull();
    if (service !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = service;
    process.env.UNSUBSCRIBE_SECRET = "test-secret";
    const url = new URL(collabUnsubscribeUrl("https://pmrfp.com", ID)!);
    expect(url.pathname).toBe("/api/email/collaborator-unsubscribe");
    const t = url.searchParams.get("t");
    expect(verifyCollabUnsubscribe(ID, t)).toBe(true);
    expect(verifyCollabUnsubscribe("00000000-0000-4000-8000-0000000000e2", t)).toBe(false);
    expect(verifyCollabUnsubscribe(ID, `${t}x`)).toBe(false);
  });
});
