"use client";

import { type InputHTMLAttributes, useActionState, useId, useState } from "react";
import { fmt as fill } from "@/i18n/format";
import { submitInquiryAction, type InquiryState } from "./actions";

type Text = {
  [k in "name" | "email" | "phone" | "company" | "projectArea" | "projectReference" | "requirements" | "requirementsHint" | "timing" | "contactMethod" | "byEmail" | "byPhone" | "consent" | "marketing" | "submit" | "sent" | "another"]: string;
} & { errors: Record<string, string> };

const input = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600";

export function InquiryForm(p: { token: string; formKey: string; formSig: string; formIssuedAt: number; supplier: string; projectArea: string; projectReference: string; text: Text; home: string }) {
  const [state, action, pending] = useActionState<InquiryState, FormData>(submitInquiryAction, { status: "idle" });
  const [method, setMethod] = useState("email");
  const t = p.text;
  const uid = useId();
  const id = (f: string) => `${uid}-${f}`;
  const code = (f: string) => state.errors?.[f as keyof NonNullable<InquiryState["errors"]>];
  const err = (f: string) => {
    const c = code(f);
    return c ? <p id={id(`${f}-error`)} className="mt-1 text-xs text-red-700" role="alert">{t.errors[c] ?? t.errors.generic}</p> : null;
  };
  /** Label tied to its input by id; errors announced and linked. */
  const field = (f: string, label: string, props: InputHTMLAttributes<HTMLInputElement>) => (
    <div className="text-sm font-medium">
      <label htmlFor={id(f)}>{label}</label>
      <input id={id(f)} name={f} className={input} aria-invalid={code(f) ? true : undefined} aria-describedby={code(f) ? id(`${f}-error`) : undefined} {...props} />
      {err(f)}
    </div>
  );

  if (state.status === "sent") {
    return (
      <div className="rounded-xl border border-teal-300 bg-teal-50 p-5 text-sm text-teal-900" role="status">
        <p className="font-semibold">{fill(t.sent, { supplier: state.supplier ?? p.supplier })}</p>
        <a href={p.home} className="mt-3 inline-block font-semibold underline">{t.another}</a>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="token" value={p.token} />
      <input type="hidden" name="formKey" value={p.formKey} />
      <input type="hidden" name="formSig" value={p.formSig} />
      <input type="hidden" name="formIssuedAt" value={p.formIssuedAt} />
      {/* A field people never see; automated submitters fill it. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {err("form")}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("name", t.name, { required: true, autoComplete: "name" })}
        {field("email", t.email, { type: "email", required: true, autoComplete: "email" })}
        {field("phone", t.phone, { type: "tel", autoComplete: "tel", required: method === "phone" })}
        {field("company", t.company, { autoComplete: "organization" })}
        {field("projectArea", t.projectArea, { required: true, defaultValue: p.projectArea })}
        {field("projectReference", t.projectReference, { defaultValue: p.projectReference })}
      </div>
      <div className="text-sm font-medium">
        <label htmlFor={id("requirements")}>{t.requirements}</label>
        <textarea id={id("requirements")} name="requirements" required rows={5} maxLength={4000} className={input}
          aria-invalid={code("requirements") ? true : undefined} aria-describedby={`${id("req-hint")}${code("requirements") ? ` ${id("requirements-error")}` : ""}`} />
        <span id={id("req-hint")} className="mt-1 block text-xs font-normal text-muted-foreground">{t.requirementsHint}</span>
        {err("requirements")}
      </div>
      {field("timing", t.timing, {})}
      <fieldset className="text-sm">
        <legend className="font-medium">{t.contactMethod}</legend>
        <div className="mt-1 flex gap-4">
          <label className="flex items-center gap-2"><input type="radio" name="contactMethod" value="email" checked={method === "email"} onChange={() => setMethod("email")} />{t.byEmail}</label>
          <label className="flex items-center gap-2"><input type="radio" name="contactMethod" value="phone" checked={method === "phone"} onChange={() => setMethod("phone")} />{t.byPhone}</label>
        </div>
      </fieldset>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required className="mt-1" aria-invalid={code("consent") ? true : undefined} aria-describedby={code("consent") ? id("consent-error") : undefined} />
        <span>{fill(t.consent, { supplier: p.supplier })}</span>
      </label>
      {err("consent")}
      <label className="flex items-start gap-2 text-sm text-muted-foreground">
        <input type="checkbox" name="marketing" className="mt-1" />
        <span>{fill(t.marketing, { supplier: p.supplier })}</span>
      </label>
      <button type="submit" disabled={pending} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
        {t.submit}
      </button>
    </form>
  );
}
