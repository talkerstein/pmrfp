"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { getCategories } from "@/lib/data/taxonomy";
import { rosterCountry } from "@/lib/roster/server";
import { getMyTrustedList } from "@/lib/trusted/data";
import { getAccountGeo } from "@/lib/visitor-geo.server";
import { DEFAULT_LOCALE, hasLocale, localizePath, type Locale } from "@/i18n/config";
import {
  RECORD_TYPES, cleanPropertyInput, cleanTaskInput, cleanVendorInput,
  type PropertyCountry, type PropertyFieldError, type RecordType, type TaskFieldError, type VendorFieldError,
} from "./rules";
import {
  addTask, addVendor, createProperty, deleteProperty, deleteTask, linkRecord, loadProperty, propertiesAvailable, removeVendor,
  setPropertyArchived, setTaskDone, unlinkRecord, updateProperty, type Scope,
} from "./store";

/**
 * The Command Centre's server actions. Each one checks the session and the
 * company before passing a Scope to the store, whose SQL checks membership
 * again. Form errors come back as keys the forms translate; one-tap buttons
 * redirect back to the page with a short status (?m=) the page shows.
 */

const ROOT = "/pm-dashboard/properties";
const ROLES = ["property_manager", "real_estate_agent"];

export type PropertiesErrorKey = "signIn" | "noOrg" | "unavailable" | "notFound" | "failed" | PropertyFieldError | VendorFieldError | TaskFieldError;

export interface FormState {
  ok?: boolean;
  error?: PropertiesErrorKey;
  /** Bumped on every successful save so the form can clear itself. */
  savedAt?: number;
}

type Context = { scope: Scope; country: PropertyCountry };

async function context(): Promise<Context | { error: PropertiesErrorKey }> {
  if (!isVpsLiveCustomerAuth() || !(await propertiesAvailable())) return { error: "unavailable" };
  const session = await getSession();
  if (!session || !ROLES.includes(session.profile.primary_role)) return { error: "signIn" };
  if (!session.organization) return { error: "noOrg" };
  const geo = await getAccountGeo(session).catch(() => null);
  return { scope: { userId: session.userId, orgId: session.organization.id }, country: rosterCountry(geo?.country, session.organization) };
}

const isUuid = (v: unknown): v is string => typeof v === "string" && z.uuid().safeParse(v).success;
const langOf = (fd: FormData): Locale => {
  const v = fd.get("lang");
  return typeof v === "string" && hasLocale(v) ? v : DEFAULT_LOCALE;
};
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;

function refresh(propertyId?: string) {
  revalidatePath(ROOT);
  revalidatePath("/pm-dashboard");
  if (propertyId) revalidatePath(`${ROOT}/${propertyId}`);
}

/** Back to the property (or the list) with a status the page shows. */
function back(fd: FormData, propertyId: string | null, message: string): never {
  const path = propertyId ? `${ROOT}/${propertyId}` : ROOT;
  redirect(localizePath(`${path}?m=${message}`, langOf(fd)));
}

// ── Properties ─────────────────────────────────────────────────────────

export async function createPropertyAction(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await context();
  if ("error" in ctx) return { error: ctx.error };
  const input = cleanPropertyInput(fields(fd), ctx.country);
  if (!input.ok) return { error: input.error };
  const id = await createProperty(ctx.scope, input.value, ctx.country);
  if (!id) return { error: "failed" };
  refresh(id);
  redirect(localizePath(`${ROOT}/${id}?m=added`, langOf(fd)));
}

export async function updatePropertyAction(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await context();
  if ("error" in ctx) return { error: ctx.error };
  const id = fd.get("property_id");
  if (!isUuid(id)) return { error: "notFound" };
  const input = cleanPropertyInput(fields(fd), ctx.country);
  if (!input.ok) return { error: input.error };
  if (!(await updateProperty(ctx.scope, id, input.value))) return { error: "notFound" };
  refresh(id);
  redirect(localizePath(`${ROOT}/${id}?m=saved`, langOf(fd)));
}

export async function archivePropertyAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  if ("error" in ctx || !isUuid(id)) back(fd, null, "error");
  const archive = fd.get("archive") === "1";
  const ok = await setPropertyArchived(ctx.scope, id, archive);
  refresh(id);
  back(fd, id, ok ? (archive ? "archived" : "restored") : "notAllowed");
}

export async function deletePropertyAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  if ("error" in ctx || !isUuid(id)) back(fd, null, "error");
  if (fd.get("confirm") !== "delete") back(fd, id, "confirmDelete");
  const ok = await deleteProperty(ctx.scope, id);
  refresh();
  if (!ok) back(fd, id, "notAllowed");
  back(fd, null, "deleted");
}

// ── Vendors ────────────────────────────────────────────────────────────

async function tradeSlugs(): Promise<Set<string>> {
  return new Set((await getCategories().catch(() => [])).map((c) => c.slug));
}

export async function addVendorAction(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await context();
  if ("error" in ctx) return { error: ctx.error };
  const id = fd.get("property_id");
  if (!isUuid(id)) return { error: "notFound" };
  const input = cleanVendorInput(fields(fd), await tradeSlugs());
  if (!input.ok) return { error: input.error };
  if (!(await addVendor(ctx.scope, id, input.value))) return { error: "notFound" };
  refresh(id);
  return { ok: true, savedAt: Date.now() };
}

/** One tap: assign a vendor the company already has in its contracts or insurance tracker. */
export async function assignKnownVendorAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  if ("error" in ctx || !isUuid(id)) back(fd, null, "error");
  const input = cleanVendorInput(fields(fd), await tradeSlugs());
  const ok = input.ok && (await addVendor(ctx.scope, id, input.value));
  refresh(id);
  back(fd, id, ok ? "vendorAssigned" : "error");
}

/** One tap: assign a trade from the user's own Trusted trades list, linked to its PMRFP profile. */
export async function assignTrustedTradeAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  const orgId = fd.get("organization_id");
  if ("error" in ctx || !isUuid(id) || !isUuid(orgId)) back(fd, null, "error");
  const { trades } = await getMyTrustedList(ctx.scope.userId);
  const trade = trades.find((t) => t.organizationId === orgId);
  const ok = Boolean(trade) && Boolean(await addVendor(ctx.scope, id, {
    vendor_name: trade!.vendor.name.slice(0, 160),
    trade_slug: null,
    service: trade!.vendor.categories[0]?.slice(0, 160) ?? null,
    contact_name: null, contact_email: null, contact_phone: null, notes: null,
  }, undefined, orgId));
  refresh(id);
  back(fd, id, ok ? "vendorAssigned" : "error");
}

export async function removeVendorAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  const vendorId = fd.get("vendor_id");
  if ("error" in ctx || !isUuid(id) || !isUuid(vendorId)) back(fd, null, "error");
  const ok = await removeVendor(ctx.scope, id, vendorId);
  refresh(id);
  back(fd, id, ok ? "vendorRemoved" : "error");
}

// ── Maintenance tasks ──────────────────────────────────────────────────

export async function addTaskAction(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await context();
  if ("error" in ctx) return { error: ctx.error };
  const id = fd.get("property_id");
  if (!isUuid(id)) return { error: "notFound" };
  const workspace = await loadProperty(ctx.scope, id);
  if (!workspace || workspace.property.archived_at) return { error: "notFound" };
  const input = cleanTaskInput(fields(fd), new Set(workspace.vendors.map((v) => v.id)));
  if (!input.ok) return { error: input.error };
  if (!(await addTask(ctx.scope, id, input.value))) return { error: "failed" };
  refresh(id);
  return { ok: true, savedAt: Date.now() };
}

export async function toggleTaskAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  const taskId = fd.get("task_id");
  if ("error" in ctx || !isUuid(id) || !isUuid(taskId)) back(fd, null, "error");
  const done = fd.get("done") === "1";
  const result = await setTaskDone(ctx.scope, id, taskId, done);
  refresh(id);
  back(fd, id, !result.ok ? "error" : done ? (result.next ? "taskDoneNext" : "taskDone") : "taskReopened");
}

export async function deleteTaskAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  const taskId = fd.get("task_id");
  if ("error" in ctx || !isUuid(id) || !isUuid(taskId)) back(fd, null, "error");
  const ok = await deleteTask(ctx.scope, id, taskId);
  refresh(id);
  back(fd, id, ok ? "taskDeleted" : "error");
}

// ── Links to the existing tools ───────────────────────────────────────

const recordType = (v: FormDataEntryValue | null): RecordType | null =>
  typeof v === "string" && (RECORD_TYPES as readonly string[]).includes(v) ? (v as RecordType) : null;
const recordId = (v: FormDataEntryValue | null): string | null => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : null);

/** Link one record ("contract:<id>"), or several at once (every "record" field). */
export async function linkRecordsAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  if ("error" in ctx || !isUuid(id)) back(fd, null, "error");
  const wanted = fd.getAll("record").flatMap((v) => {
    if (typeof v !== "string") return [];
    const [type, rid] = v.split(":");
    const t = recordType(type);
    const r = recordId(rid ?? null);
    return t && r ? [{ type: t, id: r }] : [];
  }).slice(0, 50);
  if (!wanted.length) back(fd, id, "pickRecord");
  let linked = 0;
  for (const w of wanted) if (await linkRecord(ctx.scope, id, w.type, w.id)) linked++;
  refresh(id);
  back(fd, id, linked ? "linked" : "error");
}

export async function unlinkRecordAction(fd: FormData): Promise<void> {
  const ctx = await context();
  const id = fd.get("property_id");
  const type = recordType(fd.get("record_type"));
  const rid = recordId(fd.get("record_id"));
  if ("error" in ctx || !isUuid(id) || !type || !rid) back(fd, null, "error");
  const title = fd.get("title");
  const ok = await unlinkRecord(ctx.scope, id, type, rid, typeof title === "string" ? title.slice(0, 200) : null);
  refresh(id);
  back(fd, id, ok ? "unlinked" : "error");
}
