"use client";

import { useActionState, useEffect } from "react";
import { Plus, Save } from "lucide-react";
import { toast } from "sonner";
import Link from "@/i18n/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLang } from "@/i18n/provider";
import type { Messages } from "@/i18n/dictionaries";
import type { PropertyCountry, PropertyRow } from "@/lib/properties/rules";
import { addTaskAction, addVendorAction, createPropertyAction, updatePropertyAction, type FormState } from "@/lib/properties/actions";

type P = Messages["properties"];
type Option = { value: string; label: string };

const SELECT = "mt-1 h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm";

/** Toast and inline note for a refused save; the inline note stays for screen readers. */
function useFormError(state: FormState, errors: P["errors"]) {
  useEffect(() => {
    if (state.error) toast.error(errors[state.error]);
  }, [state, errors]);
  return state.error ? (
    <p role="alert" className="mt-3 text-sm font-medium text-red-700">{errors[state.error]}</p>
  ) : null;
}

/** Add a property, or edit one. The action opens the property when it saves. */
export function PropertyForm({ property, country, provinces, types, copy, errors }: {
  property?: PropertyRow;
  country: PropertyCountry;
  provinces: string[];
  types: Option[];
  copy: P["form"];
  errors: P["errors"];
}) {
  const lang = useLang();
  const [state, action, pending] = useActionState<FormState, FormData>(property ? updatePropertyAction : createPropertyAction, {});
  const error = useFormError(state, errors);
  const v = property;
  return (
    <form action={action} className="rounded-lg border border-border bg-card p-5">
      <input type="hidden" name="lang" value={lang} />
      {v && <input type="hidden" name="property_id" value={v.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="p-name">{copy.name}</Label>
          <Input id="p-name" name="name" defaultValue={v?.name ?? ""} placeholder={copy.namePlaceholder} maxLength={160} required className="mt-1" />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="p-address">{copy.address}</Label>
          <Input id="p-address" name="address" defaultValue={v?.address ?? ""} maxLength={240} autoComplete="street-address" className="mt-1" />
        </div>
        <div>
          <Label htmlFor="p-city">{copy.city}</Label>
          <Input id="p-city" name="city" defaultValue={v?.city ?? ""} maxLength={80} autoComplete="address-level2" className="mt-1" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="p-province">{copy.province[country]}</Label>
            <select id="p-province" name="province" defaultValue={v?.province ?? ""} className={SELECT}>
              <option value="">{copy.pick}</option>
              {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="p-postal">{copy.postal[country]}</Label>
            <Input id="p-postal" name="postal_code" defaultValue={v?.postal_code ?? ""} maxLength={12} autoComplete="postal-code" className="mt-1" />
          </div>
        </div>
        <div>
          <Label htmlFor="p-type">{copy.type}</Label>
          <select id="p-type" name="property_type" defaultValue={v?.property_type ?? ""} className={SELECT}>
            <option value="">{copy.pick}</option>
            {types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="p-units">{copy.units}</Label>
          <Input id="p-units" name="units" type="number" min={0} max={100000} step={1} inputMode="numeric" defaultValue={v?.units ?? ""} className="mt-1" aria-describedby="p-units-hint" />
          <p id="p-units-hint" className="mt-1 text-xs text-muted-foreground">{copy.unitsHint}</p>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="p-notes">{copy.notes}</Label>
          <Textarea id="p-notes" name="notes" defaultValue={v?.notes ?? ""} maxLength={2000} rows={3} className="mt-1" aria-describedby="p-notes-hint" />
          <p id="p-notes-hint" className="mt-1 text-xs text-muted-foreground">{copy.notesHint}</p>
        </div>
      </div>
      {error}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {v ? <Save className="size-4" /> : <Plus className="size-4" />}
          {v ? (pending ? copy.saving : copy.save) : (pending ? copy.submitting : copy.submit)}
        </Button>
        <Link href={v ? `/pm-dashboard/properties/${v.id}` : "/pm-dashboard/properties"} className={buttonVariants({ variant: "ghost" })}>
          {copy.cancel}
        </Link>
      </div>
    </form>
  );
}

/** Assign a vendor by hand. Clears itself after each save. */
export function VendorForm({ propertyId, trades, copy, errors }: { propertyId: string; trades: Option[]; copy: P["vendors"]; errors: P["errors"] }) {
  const lang = useLang();
  const [state, action, pending] = useActionState<FormState, FormData>(addVendorAction, {});
  const error = useFormError(state, errors);
  return (
    <details className="group rounded-lg border border-border bg-card" open={Boolean(state.error)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 p-4 text-sm font-semibold">
        <Plus className="size-4" /> {copy.add}
      </summary>
      <form key={state.savedAt ?? 0} action={action} className="border-t border-border p-4">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="property_id" value={propertyId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="v-name">{copy.name}</Label>
            <Input id="v-name" name="vendor_name" maxLength={160} required className="mt-1" />
          </div>
          <div>
            <Label htmlFor="v-trade">{copy.trade}</Label>
            <select id="v-trade" name="trade_slug" defaultValue="" className={SELECT}>
              <option value="">{copy.pickTrade}</option>
              {trades.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="v-service">{copy.service}</Label>
            <Input id="v-service" name="service" maxLength={160} placeholder={copy.servicePlaceholder} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="v-contact">{copy.contact}</Label>
            <Input id="v-contact" name="contact_name" maxLength={120} autoComplete="off" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="v-email">{copy.email}</Label>
            <Input id="v-email" name="contact_email" type="email" maxLength={254} autoComplete="off" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="v-phone">{copy.phone}</Label>
            <Input id="v-phone" name="contact_phone" type="tel" maxLength={40} autoComplete="off" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="v-notes">{copy.notes}</Label>
            <Input id="v-notes" name="notes" maxLength={500} className="mt-1" />
          </div>
        </div>
        {error}
        <Button type="submit" className="mt-4" disabled={pending}>
          <Plus className="size-4" /> {pending ? copy.submitting : copy.submit}
        </Button>
      </form>
    </details>
  );
}

/** Add a maintenance task. Clears itself after each save. */
export function TaskForm({ propertyId, vendors, copy, errors, open }: {
  propertyId: string;
  vendors: Option[];
  copy: P["tasks"];
  errors: P["errors"];
  /** Opened when the property has no tasks yet. */
  open?: boolean;
}) {
  const lang = useLang();
  const [state, action, pending] = useActionState<FormState, FormData>(addTaskAction, {});
  const error = useFormError(state, errors);
  const repeats = Object.entries(copy.repeats) as [string, string][];
  return (
    <details className="group rounded-lg border border-border bg-card" open={open || Boolean(state.error)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 p-4 text-sm font-semibold">
        <Plus className="size-4" /> {copy.add}
      </summary>
      <form key={state.savedAt ?? 0} action={action} className="border-t border-border p-4">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="property_id" value={propertyId} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-4">
            <Label htmlFor="t-title">{copy.title}</Label>
            <Input id="t-title" name="title" maxLength={160} required placeholder={copy.titlePlaceholder} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="t-kind">{copy.kind}</Label>
            <select id="t-kind" name="kind" defaultValue="maintenance" className={SELECT}>
              {Object.entries(copy.kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="t-priority">{copy.priority}</Label>
            <select id="t-priority" name="priority" defaultValue="normal" className={SELECT}>
              {Object.entries(copy.priorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="t-due">{copy.dueLabel}</Label>
            <Input id="t-due" name="due_on" type="date" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="t-repeat">{copy.repeat}</Label>
            <select id="t-repeat" name="repeat_months" defaultValue="0" className={SELECT}>
              {repeats.sort((a, b) => Number(a[0]) - Number(b[0])).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="t-vendor">{copy.vendor}</Label>
            <select id="t-vendor" name="vendor_id" defaultValue="" className={SELECT}>
              <option value="">{copy.noVendor}</option>
              {vendors.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="t-details">{copy.details}</Label>
            <Textarea id="t-details" name="details" maxLength={2000} rows={2} className="mt-1" />
          </div>
        </div>
        {error}
        <Button type="submit" className="mt-4" disabled={pending}>
          <Plus className="size-4" /> {pending ? copy.submitting : copy.submit}
        </Button>
      </form>
    </details>
  );
}
