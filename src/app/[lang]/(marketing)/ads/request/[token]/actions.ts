"use server";

import { adsEnvironment, inquiryDelivery, signingSecret } from "@/lib/ads/config";
import { adsDb } from "@/lib/ads/db";
import { deliverOutbox, type InquiryErrorCode, type InquiryField, submitInquiry } from "@/lib/ads/inquiries";
import { sendSupplierInquiryAlert } from "@/lib/email/send";

export interface InquiryState {
  status: "idle" | "sent" | "error";
  supplier?: string;
  errors?: Partial<Record<InquiryField, InquiryErrorCode>>;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? "");

/**
 * Saves the request, then tries the notification once right away (the
 * maintenance job retries failures). Personal details never go in a URL:
 * errors come back as state, not a redirect.
 */
export async function submitInquiryAction(_prev: InquiryState, form: FormData): Promise<InquiryState> {
  const secret = signingSecret();
  const db = await adsDb();
  if (!secret || !db) return { status: "error", errors: { form: "generic" } };
  try {
    const out = await submitInquiry(db, {
      token: s(form, "token"), formKey: s(form, "formKey"), formSig: s(form, "formSig"), formIssuedAt: Number(s(form, "formIssuedAt")),
      name: s(form, "name"), email: s(form, "email"), phone: s(form, "phone"), company: s(form, "company"), projectArea: s(form, "projectArea"),
      projectReference: s(form, "projectReference"), requirements: s(form, "requirements"), timing: s(form, "timing"), contactMethod: s(form, "contactMethod"),
      consent: form.get("consent") === "on", marketing: form.get("marketing") === "on", website: s(form, "website"),
    }, { secret, env: adsEnvironment() });
    if (!out.ok) return { status: "error", errors: out.errors };
    if (!out.duplicate) {
      const adapter = inquiryDelivery();
      await deliverOutbox(db, {
        adapter,
        onlyInquiryId: out.inquiryId,
        notify: async ({ recipient, inquiry }) => {
          const i = inquiry as Record<string, string | null>;
          await sendSupplierInquiryAlert(recipient, {
            supplier: String(i.recipient_name), requesterName: String(i.requester_name), requesterEmail: String(i.requester_email), requesterPhone: i.requester_phone,
            company: i.company, projectArea: String(i.project_area), projectReference: i.project_reference, requirements: String(i.requirements), timing: i.timing,
            inboxUrl: "https://pmrfp.com/advertiser/inquiries",
          });
        },
      }).catch((error) => console.error("[ads] inquiry notify failed", (error as Error).message));
    }
    return { status: "sent", supplier: out.supplier };
  } catch (error) {
    console.error("[ads] inquiry failed", (error as Error).message);
    return { status: "error", errors: { form: "generic" } };
  }
}
