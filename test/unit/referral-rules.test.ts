import { describe, expect, it } from "vitest";
import {
  countReferrals, defaultInvite, inviteMessage, isRefCode, newRefCode, parseRefCookie, refCookieValue, referralBlock, referralFlag,
  referralLink, shareTargets, INVITE_MAX,
} from "@/lib/referrals/rules";
import { pickReferral } from "@/lib/referrals/credit";

describe("referral codes", () => {
  it("draws codes from the unambiguous alphabet only", () => {
    for (let seed = 0; seed < 50; seed++) {
      const code = newRefCode((n) => Uint8Array.from({ length: n }, (_, i) => (seed * 31 + i * 97) % 256));
      expect(isRefCode(code)).toBe(true);
      expect(code).not.toMatch(/[01ilo]/);
    }
    expect(isRefCode("abcdefgh")).toBe(true);
    expect(isRefCode("abcdefg1")).toBe(false);
    expect(isRefCode("ABCDEFGH")).toBe(false);
    expect(isRefCode("abc")).toBe(false);
  });

  it("builds the public link", () => {
    expect(referralLink("https://pmrfp.com/", "abcdefgh")).toBe("https://pmrfp.com/r/abcdefgh");
  });
});

describe("referral cookie", () => {
  it("round-trips and rejects anything else", () => {
    const v = refCookieValue("abcdefgh", 1765000000000);
    expect(v).toBe("abcdefgh.1765000000000.l");
    expect(parseRefCookie(v)).toEqual({ code: "abcdefgh", at: 1765000000000, source: "link" });
    expect(parseRefCookie(refCookieValue("abcdefgh", 1765000000000, "collaborator_invite"))?.source).toBe("collaborator_invite");
    expect(parseRefCookie("abcdefgh.1765000000000")?.source).toBe("link");
    for (const bad of ["", "abcdefgh", "abcdefg1.1765000000000.l", "abcdefgh.12.l", "abcdefgh.1765000000000.x", "x@y.com"]) {
      expect(parseRefCookie(bad)).toBeNull();
    }
  });

  it("prefers this browser's cookie, then the one saved with the sign-up", () => {
    const a = refCookieValue("abcdefgh", 1765000000000);
    const b = refCookieValue("hgfedcba", 1765000000000);
    expect(pickReferral(a, b)?.code).toBe("abcdefgh");
    expect(pickReferral(null, b)?.code).toBe("hgfedcba");
    expect(pickReferral("junk", 42)).toBeNull();
  });
});

describe("who can be credited", () => {
  const alice = { userId: "a", email: "alice@acme.ca" };
  it("blocks self and the same mailbox", () => {
    expect(referralBlock(alice, alice)).toBe("self");
    expect(referralBlock({ userId: "a", email: "j.doe@gmail.com" }, { userId: "b", email: "jdoe+pmrfp@gmail.com" })).toBe("same_mailbox");
    expect(referralBlock(alice, { userId: "b", email: "bob@bob.ca" })).toBeNull();
  });

  it("flags colleagues at a company domain, never free mailboxes", () => {
    expect(referralFlag(alice, { userId: "b", email: "carol@acme.ca" })).toBe("same_company_domain");
    expect(referralFlag({ userId: "a", email: "x@gmail.com" }, { userId: "b", email: "y@gmail.com" })).toBeNull();
    expect(referralFlag(alice, { userId: "b", email: "bob@bob.ca" })).toBeNull();
  });

  it("counts only unflagged referrals as successful", () => {
    expect(countReferrals(9.7, [
      { flag: null, profileComplete: true, paid: true },
      { flag: null, profileComplete: false, paid: false },
      { flag: "same_company_domain", profileComplete: true, paid: true },
    ])).toEqual({ clicks: 9, joined: 2, profileComplete: 1, paid: 1, flagged: 1 });
  });
});

describe("the invitation", () => {
  it("uses the brief's exact English text", () => {
    expect(defaultInvite("en")).toBe("Hey, I've joined PMRFP, a platform for finding projects, connecting with industry professionals and bidding on new opportunities. Thought it might be useful for your business too. It's free to join.");
  });

  it("puts the link on its own line, falls back to the default, and caps edits", () => {
    expect(inviteMessage("  Join me  ", "https://pmrfp.com/r/abcdefgh", "en")).toBe("Join me\n\nhttps://pmrfp.com/r/abcdefgh");
    expect(inviteMessage("   ", "L", "fr")).toBe(`${defaultInvite("fr")}\n\nL`);
    expect(inviteMessage("x".repeat(INVITE_MAX + 50), "L", "en").length).toBe(INVITE_MAX + 3);
  });

  it("encodes every share target", () => {
    const t = shareTargets("Hi & welcome\n\nhttps://pmrfp.com/r/abcdefgh", "https://pmrfp.com/r/abcdefgh", "Try PMRFP");
    expect(t.whatsapp).toBe("https://wa.me/?text=Hi%20%26%20welcome%0A%0Ahttps%3A%2F%2Fpmrfp.com%2Fr%2Fabcdefgh");
    expect(t.email).toBe("mailto:?subject=Try%20PMRFP&body=Hi%20%26%20welcome%0A%0Ahttps%3A%2F%2Fpmrfp.com%2Fr%2Fabcdefgh");
    expect(t.linkedin).toBe("https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fpmrfp.com%2Fr%2Fabcdefgh");
  });
});
