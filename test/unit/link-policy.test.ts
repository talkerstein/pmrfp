import { describe, expect, it } from "vitest";
import {
  REL_EARNED,
  REL_UNEARNED,
  linkEarned,
  linkStatus,
  normalizeWebsiteUrl,
  outPath,
  structuredDataUrl,
  websiteLink,
  websiteRel,
  withUtm,
  type LinkOrg,
} from "@/lib/links/policy";

const NOW = new Date("2026-12-07T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const base: LinkOrg = {
  slug: "acme-paving",
  website: "https://acmepaving.ca",
  profileStatus: "approved",
  status: "active",
  approvedAt: daysAgo(30),
  linkTrusted: false,
  paid: false,
  badgeInstalled: false,
  riskFlagged: false,
};

describe("who gets a followed link: the policy", () => {
  it("the rel strings are exactly these", () => {
    expect(REL_UNEARNED).toBe("noopener noreferrer nofollow ugc");
    expect(REL_EARNED).toBe("noopener noreferrer");
  });

  it("a free listing, new or old, is nofollow ugc", () => {
    expect(websiteRel({ ...base, approvedAt: daysAgo(0) })).toBe(REL_UNEARNED);
    expect(websiteRel(base)).toBe(REL_UNEARNED);
    expect(websiteRel({})).toBe(REL_UNEARNED);
  });

  it("a paid plan never buys a followed link, however long it has run (Google counts paid followed links as link spam)", () => {
    for (const approvedAt of [daysAgo(0), daysAgo(14), daysAgo(400), null]) {
      expect(linkEarned({ ...base, paid: true, approvedAt }), String(approvedAt)).toBe(false);
      expect(websiteRel({ ...base, paid: true, approvedAt }), String(approvedAt)).toBe(REL_UNEARNED);
    }
  });

  it("our badge on the member's site never earns a followed link (no link swaps)", () => {
    expect(linkEarned({ ...base, badgeInstalled: true, approvedAt: daysAgo(400) })).toBe(false);
    expect(linkEarned({ ...base, paid: true, badgeInstalled: true, approvedAt: daysAgo(400) })).toBe(false);
    expect(linkStatus({ ...base, paid: true, badgeInstalled: true })).toEqual({ earned: false, reason: null, approved: true, underReview: false });
  });

  it("only a trusted, approved listing is followed, from its first day", () => {
    const house = { ...base, linkTrusted: true, approvedAt: daysAgo(0) };
    expect(linkStatus(house)).toEqual({ earned: true, reason: "trusted", approved: true, underReview: false });
    expect(websiteRel(house)).toBe(REL_EARNED);
  });

  it("not approved, suspended, rejected or deleted is never followed, even trusted", () => {
    for (const profileStatus of ["pending_review", "draft", "suspended", "rejected"]) {
      expect(linkEarned({ ...base, profileStatus, paid: true, linkTrusted: true }), profileStatus).toBe(false);
      expect(linkStatus({ ...base, profileStatus, linkTrusted: true }).approved, profileStatus).toBe(false);
    }
    expect(linkEarned({ ...base, status: "suspended", linkTrusted: true })).toBe(false);
    expect(linkEarned({ ...base, status: "deleted", linkTrusted: true })).toBe(false);
  });

  it("the spam check's flag shows as under review and never makes a link followed", () => {
    const flagged = { ...base, paid: true, badgeInstalled: true, riskFlagged: true };
    expect(linkStatus(flagged)).toEqual({ earned: false, reason: null, approved: true, underReview: true });
    // An admin's trusted mark is a deliberate decision and still wins, as it did before.
    expect(linkEarned({ ...flagged, linkTrusted: true })).toBe(true);
  });

  it("a listing that isn't approved is not 'under review' (it isn't shown at all)", () => {
    expect(linkStatus({ ...base, profileStatus: "pending_review", riskFlagged: true })).toMatchObject({ approved: false, underReview: false });
  });
});

describe("the link a page prints", () => {
  it("trusted: the site itself, normal rel", () => {
    const l = websiteLink({ ...base, linkTrusted: true })!;
    expect(l).toMatchObject({ href: "https://acmepaving.ca/", rel: REL_EARNED, earned: true, label: "acmepaving.ca" });
  });

  it("everyone else, paying or not, badge or not: the counting redirect with nofollow ugc", () => {
    for (const org of [base, { ...base, paid: true }, { ...base, badgeInstalled: true }, { ...base, paid: true, badgeInstalled: true }]) {
      expect(websiteLink(org)).toMatchObject({ href: "/out/acme-paving", rel: REL_UNEARNED, earned: false, label: "acmepaving.ca" });
    }
    expect(outPath("a b")).toBe("/out/a%20b");
  });

  it("no slug to count through: a direct link, still nofollow ugc", () => {
    expect(websiteLink({ ...base, slug: null, paid: true })).toMatchObject({ href: "https://acmepaving.ca/", rel: REL_UNEARNED, earned: false });
  });

  it("no usable website: no link", () => {
    expect(websiteLink({ ...base, website: null })).toBeNull();
    expect(websiteLink({ ...base, website: "javascript:alert(1)" })).toBeNull();
    expect(websiteLink({ ...base, website: "not a url" })).toBeNull();
  });

  it("normalizes what members type", () => {
    expect(normalizeWebsiteUrl("acme.ca")).toBe("https://acme.ca/");
    expect(normalizeWebsiteUrl("HTTP://Acme.ca/about")).toBe("http://acme.ca/about");
    expect(normalizeWebsiteUrl("ftp://acme.ca")).toBeNull();
    expect(normalizeWebsiteUrl("mailto:a@b.ca")).toBeNull();
    expect(normalizeWebsiteUrl("localhost")).toBeNull();
  });

  it("structured data gets the member's site only for a trusted listing", () => {
    expect(structuredDataUrl(base)).toBeUndefined();
    expect(structuredDataUrl({ ...base, paid: true, badgeInstalled: true })).toBeUndefined();
    expect(structuredDataUrl({ ...base, linkTrusted: true })).toBe("https://acmepaving.ca/");
    expect(structuredDataUrl({ ...base, linkTrusted: true, profileStatus: "suspended" })).toBeUndefined();
  });

  it("the click-out adds utm_source and keeps everything else", () => {
    expect(withUtm("https://acme.ca/a?x=1")).toBe("https://acme.ca/a?x=1&utm_source=pmrfp.com&utm_medium=referral");
    expect(withUtm("https://acme.ca/?utm_source=x")).toBe("https://acme.ca/?utm_source=x");
  });
});
