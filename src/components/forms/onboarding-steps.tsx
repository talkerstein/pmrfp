"use client";

/**
 * Company set-up as a few short steps instead of one long form: who you are,
 * what you do, where you work (country first, then province or state, then
 * city), then optional details. One <form>, the same field names and the same
 * server action as before; the steps only change what is on screen. Every
 * field stays mounted so a single submit sends everything.
 */
import "./onboarding-steps.css";
import { useMemo, useState, type ReactNode } from "react";
import { fmt } from "@/i18n/format";
import { localizePath, type Locale } from "@/i18n/config";
import { PRODUCT_FAMILIES } from "@/lib/ads/taxonomy";

export interface StepRegion {
  slug: string;
  name: string;
  country: "CA" | "US";
  /** "province" covers states too. */
  level: "country" | "province" | "city";
  /** For a city: the province or state it is in. */
  province: string | null;
}

export interface StepsText {
  stepOf: string;
  strength: string;
  profileStrength: string;
  next: string;
  back: string;
  needName: string;
  cheers: string[];
  you: { title: string; sub: string };
  trades: { title: string; sub: string; search: string; picked: string; need: string };
  area: { title: string; sub: string; subBuyer: string; country: string; CA: string; US: string; provinces: { CA: string; US: string }; cities: string; office: string; need: string };
  boost: { title: string; sub: string; phoneWhy: string; descWhy: string };
  /** A supplier's own steps: what they sell first, then the trades that buy it. */
  supplier: {
    cheers: string[];
    sell: { title: string; sub: string; none: string };
    buyers: { title: string; sub: string; search: string; picked: string; need: string };
    area: { title: string; office: string };
    desc: { seed: string; label: string; why: string; placeholder: string };
    contact: string;
    /** Labels for lib/ads/taxonomy PRODUCT_FAMILIES, by id. */
    families: Record<string, string>;
  };
}

/** The trades a set of product families sells to, limited to trades on the list. */
export function tradesForFamilies(familyIds: readonly string[], known: readonly string[]): string[] {
  const out = new Set<string>();
  for (const f of PRODUCT_FAMILIES) if (familyIds.includes(f.id)) for (const t of f.trades) if (known.includes(t)) out.add(t);
  return [...out];
}

/**
 * Trades after a supplier taps a product family on or off. On: its trades are
 * added. Off: its trades are removed unless another picked family sells to
 * them too. Trades the supplier picked by hand are left alone.
 */
export function toggleFamily(fams: readonly string[], cats: readonly string[], id: string, known: readonly string[]): { fams: string[]; cats: string[] } {
  const on = !fams.includes(id);
  const nextFams = on ? [...fams, id] : fams.filter((x) => x !== id);
  const mine = tradesForFamilies([id], known);
  if (on) return { fams: nextFams, cats: [...new Set([...cats, ...mine])] };
  const kept = new Set(tradesForFamilies(nextFams, known));
  return { fams: nextFams, cats: cats.filter((c) => !mine.includes(c) || kept.has(c)) };
}

type Echo = (name: string) => string | undefined;

export function OnboardingSteps({
  s,
  t,
  ce,
  lang,
  action,
  pending,
  error,
  isListing,
  isSupplier = false,
  isBuyer,
  landlordAllowed,
  orgKind,
  categories,
  regions,
  market,
  next,
  award,
  echoed,
  echoedAll,
  hasEcho,
  preselectedRegions,
  preselectedCategories,
  defaultName,
  personName,
  defaultProvince,
}: {
  /** A supplier: asked what they sell and who buys it, not what jobs they want. */
  isSupplier?: boolean;
  s: StepsText;
  /** The existing auth.onboarding labels. */
  t: Record<string, string> & { orgKinds: Record<"property_manager" | "builder" | "landlord", { label: string; hint: string }> };
  ce: { notice: string; terms: string; privacy: string; marketingLabel: string };
  lang: Locale;
  action: (payload: FormData) => void;
  pending: boolean;
  error?: string;
  isListing: boolean;
  isBuyer: boolean;
  landlordAllowed: boolean;
  orgKind: "property_manager" | "builder" | "landlord";
  categories: { slug: string; name: string }[];
  regions: StepRegion[];
  market: "CA" | "US";
  next?: string | null;
  award?: string | null;
  echoed: Echo;
  echoedAll: (name: string) => string[];
  hasEcho: boolean;
  preselectedRegions: string[];
  preselectedCategories: string[];
  defaultName?: string | null;
  personName?: string | null;
  defaultProvince: string;
}) {
  const steps = isListing ? (["you", "trades", "area", "boost"] as const) : (["you", "area", "boost"] as const);
  const [i, setI] = useState(0);
  const [warn, setWarn] = useState("");
  const [kind, setKind] = useState(echoed("orgKind") ?? orgKind);
  const landlord = landlordAllowed && kind === "landlord";

  const [fullName, setFullName] = useState(echoed("fullName") ?? personName ?? "");
  const [name, setName] = useState(echoed("name") ?? defaultName ?? "");
  const [website, setWebsite] = useState(echoed("website") ?? "");
  const [cats, setCats] = useState<string[]>(hasEcho ? echoedAll("categories") : preselectedCategories);
  const [regs, setRegs] = useState<string[]>(hasEcho ? echoedAll("regions") : preselectedRegions);
  const startCountry = regions.find((r) => regs.includes(r.slug))?.country ?? market;
  const [country, setCountry] = useState<"CA" | "US">(startCountry);
  const [province, setProvince] = useState(echoed("province") ?? defaultProvince);
  const [city, setCity] = useState(echoed("city") ?? "");
  const [phone, setPhone] = useState(echoed("phone") ?? "");
  const [email, setEmail] = useState(echoed("email") ?? "");
  const [desc, setDesc] = useState(echoed("shortDescription") ?? "");
  const [q, setQ] = useState("");
  // What a supplier sells (not saved as such: it picks their trades and starts their one-line description).
  const [fams, setFams] = useState<string[]>([]);
  const [seeded, setSeeded] = useState("");
  const known = useMemo(() => categories.map((c) => c.slug), [categories]);
  const families = isSupplier ? PRODUCT_FAMILIES.filter((f) => f.trades.some((x) => known.includes(x))) : [];
  const pickFamily = (id: string) => {
    const r = toggleFamily(fams, cats, id, known);
    setFams(r.fams);
    setCats(r.cats);
    // Keep the description in step with the picks until the supplier writes their own.
    if (!desc.trim() || desc === seeded) {
      const items = r.fams.map((f) => s.supplier.families[f]).filter(Boolean).join(", ");
      const text = items ? fmt(s.supplier.desc.seed, { items }).slice(0, 300) : "";
      setDesc(text);
      setSeeded(text);
    }
  };
  const cheers = isSupplier ? s.supplier.cheers : s.cheers;

  const inCountry = useMemo(() => regions.filter((r) => r.country === country), [regions, country]);
  const provinces = inCountry.filter((r) => r.level === "province");
  const pickedProvinceNames = new Set(provinces.filter((r) => regs.includes(r.slug)).map((r) => r.name));
  const allCities = inCountry.filter((r) => r.level === "city");
  // Cities follow the provinces picked; with none picked, every city in the country.
  const cities = pickedProvinceNames.size ? allCities.filter((r) => r.province && pickedProvinceNames.has(r.province)) : allCities;
  const shownCats = q.trim() ? categories.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase())) : categories;

  const toggle = (set: (fn: (v: string[]) => string[]) => void, slug: string) => set((list) => (list.includes(slug) ? list.filter((x) => x !== slug) : [...list, slug]));

  // How complete the listing is. Only counts what the visitor actually filled in.
  const parts: [boolean, number][] = isListing
    ? [[!!name.trim(), 20], [cats.length > 0, 20], [regs.length > 0, 20], [!!website.trim(), 10], [!!city.trim(), 5], [!!phone.trim(), 10], [!!email.trim(), 5], [!!desc.trim(), 10]]
    : [[!!fullName.trim(), 20], [!!name.trim() || landlord, 25], [!!province.trim(), 15], [!!city.trim(), 10], [!!website.trim(), 10], [!!phone.trim(), 10], [!!desc.trim(), 10]];
  const strength = parts.reduce((n, [on, pts]) => n + (on ? pts : 0), 0);

  const problem = (step: (typeof steps)[number]): string => {
    if (step === "you" && (!fullName.trim() || (!name.trim() && !landlord))) return s.needName;
    if (step === "trades" && cats.length === 0) return isSupplier ? s.supplier.buyers.need : s.trades.need;
    if (step === "area" && isListing && regs.length === 0) return s.area.need;
    return "";
  };
  const go = (to: number) => {
    if (to > i) {
      const p = problem(steps[i]);
      if (p) return setWarn(p);
    }
    setWarn("");
    setI(to);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const step = steps[i];
  const last = i === steps.length - 1;
  const show = (k: (typeof steps)[number] | "trades") => ({ hidden: step !== k, className: "ob-step" });

  return (
    <form
      action={action}
      noValidate
      className="ob"
      onSubmit={(e) => {
        // The whole form is one submit; an earlier step with a gap sends the visitor back to it.
        const bad = steps.findIndex((k) => problem(k));
        if (bad !== -1) {
          e.preventDefault();
          setWarn(problem(steps[bad]));
          setI(bad);
        }
      }}
    >
      <input type="hidden" name="lang" value={lang} />
      {next && <input type="hidden" name="next" value={next} />}
      {award && <input type="hidden" name="award" value={award} />}
      {isListing && cats.map((c) => <input key={c} type="hidden" name="categories" value={c} />)}
      {isListing && regs.map((r) => <input key={r} type="hidden" name="regions" value={r} />)}

      <div className="ob-top">
        <div className="ob-dots" aria-hidden>
          {steps.map((k, n) => <i key={k} className={n < i ? "done" : n === i ? "on" : undefined} />)}
        </div>
        <div className="ob-meta">
          <span>{fmt(s.stepOf, { n: i + 1, total: steps.length })}</span>
          <span className="ob-strength">
            {isListing ? s.strength : s.profileStrength} <b key={strength}>{strength}%</b>
          </span>
        </div>
        <div className="ob-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={strength} aria-label={isListing ? s.strength : s.profileStrength}>
          <i style={{ width: `${strength}%` }} />
        </div>
        {i > 0 && <p key={i} className="ob-cheer">{cheers[Math.min(i - 1, cheers.length - 1)]}</p>}
      </div>

      {(error || warn) && <p role="alert" className="ob-alert">{warn || error}</p>}

      <section {...show("you")}>
        <h2>{s.you.title}</h2>
        <p className="ob-sub">{s.you.sub}</p>
        {isBuyer && (
          <fieldset className="ob-kinds">
            <legend>{t.describes}</legend>
            {(["property_manager", "landlord", "builder"] as const).map((value) => (
              <label key={value} className="ob-kind">
                <input type="radio" name="orgKind" value={value} checked={kind === value} onChange={() => setKind(value)} />
                <span><b>{t.orgKinds[value].label}</b><span>{t.orgKinds[value].hint}</span></span>
              </label>
            ))}
          </fieldset>
        )}
        <Field label={t.yourName} hint={t.yourNameHint}>
          <input name="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" maxLength={120} enterKeyHint="next" />
        </Field>
        <Field label={landlord ? t.landlordName : t.companyName}>
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" placeholder={landlord ? t.landlordNamePlaceholder : undefined} enterKeyHint="next" />
        </Field>
        <Field label={t.website} hint={isListing ? t.websiteHint : undefined}>
          <input name="website" value={website} onChange={(e) => setWebsite(e.target.value)} autoComplete="url" inputMode="url" placeholder="example.com" autoCapitalize="none" />
        </Field>
      </section>

      {isListing && (
        <section {...show("trades")}>
          <h2>{isSupplier ? s.supplier.sell.title : s.trades.title}</h2>
          <p className="ob-sub">{isSupplier ? s.supplier.sell.sub : s.trades.sub}</p>
          {isSupplier && (
            <>
              <div className="ob-chips" data-testid="supplier-families">
                {families.map((f) => (
                  <button key={f.id} type="button" className="ob-chip" aria-pressed={fams.includes(f.id)} onClick={() => pickFamily(f.id)}>{s.supplier.families[f.id] ?? f.label}</button>
                ))}
              </div>
              <p className="ob-hint" style={{ marginTop: 10 }}>{s.supplier.sell.none}</p>
              <div className="ob-label">{s.supplier.buyers.title}</div>
              <p className="ob-sub">{s.supplier.buyers.sub}</p>
            </>
          )}
          <div className="ob-row">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={isSupplier ? s.supplier.buyers.search : s.trades.search} aria-label={isSupplier ? s.supplier.buyers.search : s.trades.search} className="ob-search" />
            <span className="ob-count">{fmt(isSupplier ? s.supplier.buyers.picked : s.trades.picked, { n: cats.length })}</span>
          </div>
          <div className="ob-chips">
            {shownCats.map((c) => (
              <button key={c.slug} type="button" className="ob-chip" aria-pressed={cats.includes(c.slug)} onClick={() => toggle(setCats, c.slug)}>{c.name}</button>
            ))}
          </div>
        </section>
      )}

      <section {...show("area")}>
        <h2>{isSupplier ? s.supplier.area.title : s.area.title}</h2>
        <p className="ob-sub">{isListing ? s.area.sub : s.area.subBuyer}</p>
        <div className="ob-label">{s.area.country}</div>
        <div className="ob-seg" role="group" aria-label={s.area.country}>
          {(["CA", "US"] as const).map((c) => (
            <button key={c} type="button" aria-pressed={country === c} onClick={() => setCountry(c)}>{s.area[c]}</button>
          ))}
        </div>
        {isListing && provinces.length > 0 && (
          <>
            <div className="ob-label">{s.area.provinces[country]}</div>
            <div className="ob-chips">
              {provinces.map((r) => (
                <button key={r.slug} type="button" className="ob-chip" aria-pressed={regs.includes(r.slug)} onClick={() => toggle(setRegs, r.slug)}>{r.name}</button>
              ))}
            </div>
          </>
        )}
        {isListing && cities.length > 0 && (
          <>
            <div className="ob-label">{s.area.cities}</div>
            <div className="ob-chips">
              {cities.map((r) => (
                <button key={r.slug} type="button" className="ob-chip" aria-pressed={regs.includes(r.slug)} onClick={() => toggle(setRegs, r.slug)}>{r.name}</button>
              ))}
            </div>
          </>
        )}
        <div className="ob-label">{isSupplier ? s.supplier.area.office : s.area.office}</div>
        <div className="ob-two">
          <Field label={t.province}>
            <input name="province" value={province} onChange={(e) => setProvince(e.target.value)} list="ob-provinces" autoComplete="address-level1" />
          </Field>
          <Field label={t.city}>
            <input name="city" value={city} onChange={(e) => setCity(e.target.value)} list="ob-cities" autoComplete="address-level2" />
          </Field>
        </div>
        <datalist id="ob-provinces">{provinces.map((r) => <option key={r.slug} value={r.name} />)}</datalist>
        <datalist id="ob-cities">{allCities.map((r) => <option key={r.slug} value={r.name} />)}</datalist>
      </section>

      <section {...show("boost")}>
        <h2>{s.boost.title}</h2>
        <p className="ob-sub">{s.boost.sub}</p>
        <div className="ob-two">
          <Field label={t.phone} hint={s.boost.phoneWhy}>
            <input name="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" />
          </Field>
          <Field label={t.email}>
            <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" />
          </Field>
        </div>
        <Field label={isSupplier ? s.supplier.desc.label : t.shortDescription} hint={isSupplier ? s.supplier.desc.why : s.boost.descWhy}>
          <textarea name="shortDescription" rows={2} maxLength={300} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={isSupplier ? s.supplier.desc.placeholder : landlord ? t.landlordDescriptionPlaceholder : t.shortDescriptionPlaceholder} />
        </Field>
        {isListing && (
          <Field label={isSupplier ? s.supplier.contact : t.contact}>
            <select name="publicContactVisibility" defaultValue={echoed("publicContactVisibility") ?? "request_intro"}>
              <option value="show_contact">{t.contactShow}</option>
              <option value="request_intro">{t.contactIntro}</option>
              <option value="hide_contact">{t.contactHide}</option>
            </select>
          </Field>
        )}
        {isListing && (
          // The free weekly email, only for people who ask. Never pre-ticked (CASL): the tick is the consent.
          <label className="ob-tick" data-testid="weekly-email-opt-in">
            <input type="checkbox" name="weekly_email" value="on" defaultChecked={echoed("weekly_email") === "on"} />
            <span>{t.weeklyEmailLabel}</span>
          </label>
        )}
        <label className="ob-tick plain">
          {/* Never pre-ticked: a ticked box is not consent (CASL). Only an explicit tick is recorded. */}
          <input type="checkbox" name="marketing" value="on" />
          <span>{ce.marketingLabel}</span>
        </label>
        <p className="ob-notice" data-testid="email-notice">
          {ce.notice} <a href={localizePath("/terms", lang)}>{ce.terms}</a> · <a href={localizePath("/privacy", lang)}>{ce.privacy}</a>
        </p>
      </section>

      <div className="ob-nav">
        {i > 0 ? <button type="button" className="ob-back" onClick={() => go(i - 1)}>{s.back}</button> : <span />}
        {last ? (
          <button type="submit" className="ob-go" disabled={pending}>{pending ? t.saving : isListing ? t.finish : t.createOrg}</button>
        ) : (
          <button type="button" className="ob-go" onClick={() => go(i + 1)}>{s.next}</button>
        )}
      </div>
    </form>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="ob-field">
      <span className="ob-flabel">{label}</span>
      {children}
      {hint && <span className="ob-hint">{hint}</span>}
    </label>
  );
}
