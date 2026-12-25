import { describe, expect, it } from "vitest";
import { suggestEmailFix } from "@/lib/auth/email-typo";
import { getDictionary } from "@/i18n/dictionaries";

/**
 * A mistyped mail provider at sign-up sends the link nowhere. The form names
 * the address the person most likely meant. Synthetic addresses only.
 */

describe("suggestEmailFix", () => {
  it.each([
    ["pat.example@gnail.com", "pat.example@gmail.com"],
    ["pat.example@gmial.com", "pat.example@gmail.com"],
    ["pat.example@GMAI.com", "pat.example@gmail.com"],
    ["pat.example@hotmial.com", "pat.example@hotmail.com"],
    ["pat.example@outlok.com", "pat.example@outlook.com"],
    ["pat.example@yaho.com", "pat.example@yahoo.com"],
    ["pat.example@gmail.con", "pat.example@gmail.com"],
    ["pat.example@example-roofing.con", "pat.example@example-roofing.com"],
    ["pat.example@gnail.con", "pat.example@gmail.com"],
  ])("%s -> %s", (typed, meant) => {
    expect(suggestEmailFix(typed)).toBe(meant);
  });

  it.each([
    "pat.example@gmail.com",
    "pat.example@hotmail.ca",
    "pat.example@outlook.com",
    "pat.example@example-roofing.ca",
    "pat.example@gmail.example.com",
    "pat.example@condo.example",
    "not-an-address",
    "@gnail.com",
  ])("leaves %s alone", (typed) => {
    expect(suggestEmailFix(typed)).toBeNull();
  });
});

it("the form's question names the address, in every language", () => {
  for (const lang of ["en", "fr", "es"] as const) {
    expect(getDictionary(lang).auth.actions.emailTypo).toContain("{email}");
  }
});
