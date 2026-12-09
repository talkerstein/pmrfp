/**
 * Wording for /contract-winners by the visitor's country.
 *
 * The list is country-first (a U.S. visitor never sees Canada's winners), so the
 * headline has to follow the same switch. Award notices are Canadian today: a
 * U.S. visitor with no U.S. winners is told that plainly instead of reading a
 * Canadian headline over an empty page.
 */
export interface WinnersCopyText {
  h1: string;
  h1US: string;
  h1USEmpty: string;
  sub: string;
  subUSEmpty: string;
  closeEyebrow: string;
  closeEyebrowUS: string;
}

export interface WinnersCopy {
  h1: string;
  sub: string;
  closeEyebrow: string;
  /** Canadian report and City of Toronto links belong to Canadian visitors only. */
  canadianLinks: boolean;
}

export function winnersCopy(t: WinnersCopyText, country: "CA" | "US", winners: number): WinnersCopy {
  if (country !== "US") return { h1: t.h1, sub: t.sub, closeEyebrow: t.closeEyebrow, canadianLinks: true };
  return {
    h1: winners ? t.h1US : t.h1USEmpty,
    sub: winners ? t.sub : t.subUSEmpty,
    closeEyebrow: t.closeEyebrowUS,
    canadianLinks: false,
  };
}
