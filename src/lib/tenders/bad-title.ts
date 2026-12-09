/**
 * Titles that say nothing: a cut-off fragment ("...is seeking bids for Contract
 * No"), a pointer ("Please see Ariba event..."), or a bare URL. One rule shared
 * by the tender board (import and display) and project intelligence, so the two
 * never disagree about which titles are junk.
 */

/** Opening words of a sentence that carries no scope (portal pointers, meeting notices, legal terms). */
export const TITLE_NOISE = /^(?:an? (?:optional|mandatory) (?:information|site|pre-bid) meeting|the (?:optional|mandatory) (?:information|site|pre-bid) meeting|please see|refer to|https?:|if you do not have|it is the intention|notwithstanding|the solicitation is now open|this rf[a-z]+ is intended|suppliers on the current roster)|^\.?\d?\s*to prospective suppliers to submit bids for the performance of the work/i;

/** A title that is a fragment, a pointer or a URL, never a description of the work. */
export const BAD_TITLE = /invitation by the city$|^please see|^refer to|https?:|contract no\.?$|is seeking bids for$|^offers are invited$|performance of the work$|^to prospective|^(?:the )?following (?:suppliers?|firms?|bidders?)\b|\b(?:contract|rf[a-z]+|tender|bid|doc(?:ument)?|solicitation|ref(?:erence)?)\s+(?:no|nos|number|#)\.?$|is (?:seeking|inviting) (?:bids|proposals|quotations|tenders)(?: for)?$/i;

/**
 * The status lines PMRFP writes at the top of an award's summary and scope
 * ("Awarded October 6, 2026 to X — value not disclosed. Past public contract
 * issued by …"). They describe the award, never the work, so they are never a title.
 */
export const STATUS_LINE = /^awarded\b.{0,40}?\sto\s|^past public contract\b/i;

/** True when the title is junk and a better field should stand in for it. */
export function isBadTenderTitle(title: string | null | undefined): boolean {
  const t = (title ?? "").trim();
  if (t.length < 12) return true;
  return BAD_TITLE.test(t) || TITLE_NOISE.test(t) || STATUS_LINE.test(t);
}

export const RFX_LABEL: Record<string, string> = {
  RFT: "Tender", RFQ: "Quotation request", RFP: "Proposal request", NRFP: "Negotiated proposal request",
  RFSQ: "Supplier prequalification", RFI: "Request for information", REOI: "Expression of interest", OTP: "City sale",
};

/** "Tender 5799155325 (Facilities Management)": the last resort when no field names the work. */
export function labelTitle(rfx: string | null | undefined, doc: string, division?: string | null): string {
  const label = RFX_LABEL[(rfx ?? "").toUpperCase()] ?? "Solicitation";
  return division ? `${label} ${doc} (${division})` : `${label} ${doc}`;
}
