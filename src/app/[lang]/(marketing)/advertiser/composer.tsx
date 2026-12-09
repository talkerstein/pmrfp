"use client";

import { type KeyboardEvent, type PointerEvent, type ReactNode, useId, useMemo, useRef, useState } from "react";
import { ImagePlus, Laptop, Loader2, Plus, Smartphone, Trash2, X } from "lucide-react";
import { AdCard, type AdCardText } from "@/components/ads/ad-card";
import { FRAME_TITLE, PlacementFrame } from "@/components/ads/placement-frame";
import { AD_RATIO_IDS, AD_RATIOS, clampPct, type ImageFit, MAX_IMAGE_BYTES, MAX_LOGO_BYTES, sizeAdvice } from "@/lib/ads/creative-shape";
import {
  checkDestination,
  checkLinkTags,
  DESTINATION_TEXT,
  displayHost,
  LINK_TAG_TEXT,
  type LinkTag,
  MAX_LINK_TAGS,
  TAG_MACROS,
  type TagMacro,
  trackedUrl,
  type TrackingMode,
} from "@/lib/ads/destination";
import type { RenderableAd } from "@/lib/ads/serve";
import { cn } from "@/lib/utils";
import { field, hint, label, primaryBtn, quietBtn, section, sectionTitle } from "./styles";

export interface ComposerAsset {
  id: string;
  url: string;
  width: number;
  height: number;
  dominant: string;
}

export interface ComposerInitial {
  headline: string;
  body: string;
  ctaType: "materials_quote" | "supplier_visit" | "trade_account";
  ctaLabel: string;
  destinationUrl: string;
  language: "en" | "fr" | "es";
  branchId: string | null;
  image: ComposerAsset | null;
  focalX: number;
  focalY: number;
  fit: ImageFit;
  alt: string;
  logo: ComposerAsset | null;
  trackingMode: TrackingMode;
  linkTags: LinkTag[];
}

const PLACEMENTS = ["opportunity_detail_supplier", "opportunity_list_inline", "trade_region_sponsor"] as const;
const SAMPLE_MACROS: Record<TagMacro, string> = { placement: "opportunity_detail_supplier", region: "ON", trade: "electrical", campaign: "your-campaign-id", lang: "en", click_id: "c9f2a1" };

/**
 * Write an ad and see it as it will appear, while typing. Everything here is
 * a draft: the server checks it all again on save and PMRFP reviews it before
 * anyone sees it.
 */
export function CreativeComposer({
  action,
  hidden,
  supplierName,
  approvedDomain,
  branches,
  initial,
  why,
  region,
  trade,
  cardText,
  lang,
  submitLabel,
  submitNote,
  disabled = false,
  children,
}: {
  action: (f: FormData) => void | Promise<void>;
  hidden: Record<string, string>;
  supplierName: string;
  approvedDomain: string | null;
  branches: { id: string; name: string; city: string | null }[];
  initial: ComposerInitial;
  why: string;
  region: string;
  trade: string;
  cardText: AdCardText;
  lang: string;
  submitLabel: string;
  submitNote?: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const [headline, setHeadline] = useState(initial.headline);
  const [body, setBody] = useState(initial.body);
  const [ctaType, setCtaType] = useState(initial.ctaType);
  const [ctaLabel, setCtaLabel] = useState(initial.ctaLabel);
  const [dest, setDest] = useState(initial.destinationUrl);
  const [language, setLanguage] = useState(initial.language);
  const [branchId, setBranchId] = useState(initial.branchId ?? branches[0]?.id ?? "");
  const [image, setImage] = useState(initial.image);
  const [focal, setFocal] = useState({ x: initial.focalX, y: initial.focalY });
  const [fit, setFit] = useState<ImageFit>(initial.fit);
  const [alt, setAlt] = useState(initial.alt);
  const [logo, setLogo] = useState(initial.logo);
  const [mode, setMode] = useState<TrackingMode>(initial.trackingMode);
  const [tags, setTags] = useState<LinkTag[]>(initial.linkTags);
  const [placement, setPlacement] = useState<(typeof PLACEMENTS)[number]>("opportunity_detail_supplier");
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [destTouched, setDestTouched] = useState(Boolean(initial.destinationUrl));

  const destProblems = dest ? checkDestination(dest, approvedDomain) : [];
  const tagProblems = useMemo(() => checkLinkTags(tags.filter(([k, v]) => k || v), dest, mode), [tags, dest, mode]);
  const finalUrl = useMemo(() => {
    if (!dest || destProblems.length) return null;
    try {
      return trackedUrl(dest, { campaignId: SAMPLE_MACROS.campaign, placement: SAMPLE_MACROS.placement, medium: "display", mode, tags: tags.filter(([k]) => k), macros: { ...SAMPLE_MACROS, region, trade, lang: language } });
    } catch {
      return null;
    }
  }, [dest, destProblems.length, mode, tags, region, trade, language]);
  const branch = branches.find((b) => b.id === branchId) ?? null;
  const blocked = disabled || destProblems.length > 0 || tagProblems.length > 0;

  const ad: RenderableAd = {
    token: "preview",
    decisionId: "preview",
    supplierName,
    branchName: branch ? `${branch.name}${branch.city ? `, ${branch.city}` : ""}` : null,
    headline: headline.trim() || "Your headline goes here",
    body: body.trim() || "Your message: what you supply, where you deliver, and why a contractor should ask you for pricing.",
    ctaType,
    ctaLabel: ctaLabel.trim() || "Visit website",
    placement,
    why,
    preview: true,
    image: image ? { src: { landscape: image.url, square: image.url, portrait: image.url }, alt, background: image.dominant, focal: { ...focal, fit } } : null,
    logo: logo?.url ?? null,
    host: displayHost(dest),
  };

  return (
    <form action={action} className="grid items-start gap-8 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="imageAssetId" value={image?.id ?? ""} />
      <input type="hidden" name="imageFocalX" value={focal.x} />
      <input type="hidden" name="imageFocalY" value={focal.y} />
      <input type="hidden" name="imageFit" value={fit} />
      <input type="hidden" name="logoAssetId" value={logo?.id ?? ""} />
      <input type="hidden" name="linkTags" value={JSON.stringify(tags.filter(([k, v]) => k || v))} />

      {/* Preview first on small screens; on wide screens it sits beside the form and follows it. */}
      <div className="order-first xl:order-last xl:sticky xl:top-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Where to preview" className="inline-flex rounded-full border border-[#E3E4EE] bg-white p-1">
            {PLACEMENTS.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={placement === p}
                onClick={() => setPlacement(p)}
                className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition-colors", placement === p ? "bg-[#282B59] text-white" : "text-[#4B4F6B] hover:text-[#1B1D3A]")}
              >
                {FRAME_TITLE[p].title}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-full border border-[#E3E4EE] bg-white p-1" aria-label="Screen size">
            {(["desktop", "phone"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={device === d}
                aria-label={d === "desktop" ? "Desktop" : "Phone"}
                onClick={() => setDevice(d)}
                className={cn("flex size-8 items-center justify-center rounded-full transition-colors", device === d ? "bg-[#282B59] text-white" : "text-[#4B4F6B] hover:text-[#1B1D3A]")}
              >
                {d === "desktop" ? <Laptop className="size-4" aria-hidden /> : <Smartphone className="size-4" aria-hidden />}
              </button>
            ))}
          </div>
        </div>
        <div className={cn("mx-auto mt-3 transition-[max-width] duration-300", device === "phone" ? "max-w-[24rem]" : "max-w-none")}>
          <PlacementFrame placement={placement}>
            <AdCard ad={ad} text={cardText} lang={lang} interactive={false} />
          </PlacementFrame>
        </div>
        <p className="mt-2 text-xs text-[#4B4F6B]">Live preview. Buttons are switched off here; your saved draft has working previews.</p>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <fieldset className={section}>
          <legend className="sr-only">Words</legend>
          <h2 className={sectionTitle}>Words</h2>
          <div className="mt-4 flex flex-col gap-4">
            <Counted label="Headline" max={70} value={headline}>
              <input name="headline" required maxLength={70} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Panels and breakers for Toronto contractors" className={field} />
            </Counted>
            <Counted label="Message" max={180} value={body}>
              <textarea name="body" required maxLength={180} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Same-day pickup at our Toronto branch. Send your takeoff and get project pricing." className={cn(field, "resize-y")} />
            </Counted>
            <label className={label}>
              Main button
              <select name="ctaType" value={ctaType} onChange={(e) => setCtaType(e.target.value as ComposerInitial["ctaType"])} className={field}>
                <option value="materials_quote">Request project pricing (PMRFP form, recommended)</option>
                <option value="supplier_visit">Visit our website</option>
                <option value="trade_account">Open a trade account</option>
              </select>
            </label>
            <Counted label="Website button text" max={28} value={ctaLabel}>
              <input name="ctaLabel" required maxLength={28} value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} className={field} />
            </Counted>
          </div>
        </fieldset>

        <fieldset className={section}>
          <legend className="sr-only">Picture and logo</legend>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={sectionTitle}>Picture</h2>
            <span className="text-xs text-[#4B4F6B]">Optional</span>
          </div>
          <p className={hint}>Upload one picture. PMRFP cuts it to every ad shape for you; move the dot to keep what matters in frame.</p>
          <div className="mt-4">
            {image ? (
              <ImageEditor image={image} focal={focal} setFocal={setFocal} fit={fit} setFit={setFit} onRemove={() => setImage(null)} onReplace={setImage} />
            ) : (
              <Uploader kind="image" onDone={setImage} />
            )}
          </div>
          {image && (
            <label className={cn(label, "mt-4")}>
              Describe the picture <span className="font-normal text-[#4B4F6B]">(for screen readers; leave empty if it only decorates)</span>
              <input name="imageAlt" maxLength={140} value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Stacked breaker panels in our Toronto warehouse" className={field} />
            </label>
          )}
          <div className="mt-5 border-t border-dashed border-[#E3E4EE] pt-5">
            <div className="flex items-center gap-4">
              <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#E3E4EE] bg-white">
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the advertiser's own upload, private preview
                  <img src={logo.url} alt="" className="size-full object-contain p-1.5" />
                ) : (
                  <span className="font-heading text-sm font-bold text-[#4B4F6B]">Logo</span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className={label}>Logo <span className="font-normal text-[#4B4F6B]">(optional; otherwise your initials)</span></p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Uploader kind="logo" onDone={setLogo} compact />
                  {logo && (
                    <button type="button" onClick={() => setLogo(null)} className={quietBtn}>
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </fieldset>

        <fieldset className={section}>
          <legend className="sr-only">Link and tracking</legend>
          <h2 className={sectionTitle}>Link</h2>
          <label className={cn(label, "mt-4")}>
            Website link <span className="font-normal text-[#4B4F6B]">(on {approvedDomain ?? "your approved domain"})</span>
            <input
              name="destinationUrl"
              required
              inputMode="url"
              value={dest}
              onChange={(e) => setDest(e.target.value.trim())}
              onBlur={() => setDestTouched(true)}
              aria-invalid={destTouched && destProblems.length > 0}
              placeholder={`https://${approvedDomain ?? "example.com"}/contractors`}
              className={field}
            />
          </label>
          {destTouched && destProblems.length > 0 && (
            <ul role="alert" className="mt-1.5 space-y-0.5 text-xs text-red-700">
              {destProblems.map((p) => <li key={p}>{DESTINATION_TEXT[p]}</li>)}
            </ul>
          )}

          <div className="mt-5" role="radiogroup" aria-label="Tracking tags">
            <p className={label}>Tracking</p>
            <div className="mt-2 grid gap-2">
              {([
                ["pmrfp", "PMRFP's standard tags", "Adds utm_source=pmrfp and the campaign, placement and medium, so your analytics shows PMRFP as a source."],
                ["own", "Only my own tags", "PMRFP adds nothing. Set utm_ or affiliate tags yourself below."],
              ] as const).map(([value, title, text]) => (
                <label key={value} className={cn("flex cursor-pointer gap-3 rounded-2xl border p-3 transition-colors", mode === value ? "border-[#282B59] bg-[#F5F5FA]" : "border-[#E3E4EE] hover:border-[#C9CBE0]")}>
                  <input type="radio" name="trackingMode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1 accent-[#282B59]" />
                  <span>
                    <span className="block text-sm font-semibold text-[#1B1D3A]">{title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-[#4B4F6B]">{text}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <TagEditor tags={tags} setTags={setTags} problems={tagProblems} />

          <div className="mt-5 rounded-2xl bg-[#F5F5FA] p-3">
            <p className="text-xs font-semibold text-[#1B1D3A]">Visitors land on</p>
            <p className="mt-1 break-all font-mono text-[11px] leading-relaxed text-[#4B4F6B]">{finalUrl ?? "Enter your website link above."}</p>
            {finalUrl && <p className="mt-1 text-[11px] text-[#4B4F6B]">Sample values shown for {"{braces}"}; each click fills in the real ones.</p>}
          </div>
        </fieldset>

        <fieldset className={section}>
          <legend className="sr-only">Language and branch</legend>
          <h2 className={sectionTitle}>Language and branch</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={label}>
              Ad language
              <select name="language" value={language} onChange={(e) => setLanguage(e.target.value as ComposerInitial["language"])} className={field}>
                <option value="en">English</option>
                <option value="fr">French</option>
                <option value="es">Spanish</option>
              </select>
            </label>
            <label className={label}>
              Branch shown and receiving requests
              <select name="branchId" value={branchId} onChange={(e) => setBranchId(e.target.value)} className={field}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.city ? `, ${b.city}` : ""}</option>)}
              </select>
            </label>
          </div>
          {region === "QC" && language !== "fr" && <p className="mt-2 text-xs text-amber-800">Québec placements need the ad in French.</p>}
        </fieldset>

        {children}

        <div className="flex flex-wrap items-center gap-4">
          <button className={primaryBtn} disabled={blocked}>{submitLabel}</button>
          <p className="max-w-sm text-xs leading-relaxed text-[#4B4F6B]">
            {submitNote ?? "Ads must not look like tenders, claim PMRFP endorsement or promise results. French pages show French ads only."}
          </p>
        </div>
      </div>
    </form>
  );
}

function Counted({ label: text, max, value, children }: { label: string; max: number; value: string; children: ReactNode }) {
  const n = value.length;
  return (
    <label className={label}>
      <span className="flex items-baseline justify-between gap-2">
        {text}
        <span className={cn("font-mono text-[11px] font-normal tabular-nums", n > max * 0.9 ? "text-amber-700" : "text-[#8A8DA6]")}>
          {n}/{max}
        </span>
      </span>
      {children}
    </label>
  );
}

function Uploader({ kind, onDone, compact = false }: { kind: "image" | "logo"; onDone: (a: ComposerAsset) => void; compact?: boolean }) {
  const id = useId();
  const [state, setState] = useState<{ busy: boolean; error: string | null; advice: string | null }>({ busy: false, error: null, advice: null });
  const [over, setOver] = useState(false);
  const max = kind === "logo" ? MAX_LOGO_BYTES : MAX_IMAGE_BYTES;

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > max) return setState({ busy: false, error: `That file is over ${Math.round(max / 1024 / 1024)} MB.`, advice: null });
    setState({ busy: true, error: null, advice: null });
    const body = new FormData();
    body.set("file", file);
    body.set("kind", kind);
    try {
      const r = await fetch("/api/ads/assets", { method: "POST", body, credentials: "same-origin" });
      const j = (await r.json().catch(() => ({}))) as { id?: string; url?: string; width?: number; height?: number; dominant?: string; message?: string; advice?: string | null };
      if (!r.ok || !j.id || !j.url) return setState({ busy: false, error: j.message ?? "The upload failed. Please try again.", advice: null });
      setState({ busy: false, error: null, advice: j.advice ?? null });
      onDone({ id: j.id, url: j.url, width: j.width ?? 0, height: j.height ?? 0, dominant: j.dominant ?? "#f5f5fa" });
    } catch {
      setState({ busy: false, error: "The upload failed. Check your connection and try again.", advice: null });
    }
  }

  const input = (
    <input
      id={id}
      type="file"
      accept="image/jpeg,image/png,image/webp,image/avif"
      className="sr-only"
      disabled={state.busy}
      onChange={(e) => {
        void upload(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );

  if (compact) {
    return (
      <span>
        <label htmlFor={id} className={cn(quietBtn, "cursor-pointer")}>
          {state.busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {state.busy ? "Uploading…" : "Upload logo"}
        </label>
        {input}
        {state.error && <span role="alert" className="mt-1 block text-xs text-red-700">{state.error}</span>}
      </span>
    );
  }

  return (
    <div>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void upload(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors",
          over ? "border-[#282B59] bg-[#F5F5FA]" : "border-[#D5D7E6] hover:border-[#282B59] hover:bg-[#FAFAFD]",
          state.busy && "pointer-events-none opacity-70",
        )}
      >
        {state.busy ? <Loader2 className="size-6 animate-spin text-[#282B59]" aria-hidden /> : <ImagePlus className="size-6 text-[#282B59]" aria-hidden />}
        <span className="text-sm font-semibold text-[#1B1D3A]">{state.busy ? "Uploading and checking…" : "Drop a picture here, or browse"}</span>
        <span className="text-xs text-[#4B4F6B]">JPEG, PNG, WebP or AVIF, up to 8 MB. 1200 × 628 or larger looks sharpest.</span>
      </label>
      {input}
      {state.error && <p role="alert" className="mt-2 text-xs text-red-700">{state.error}</p>}
      {state.advice && <p className="mt-2 text-xs text-amber-800">{state.advice}</p>}
    </div>
  );
}

function ImageEditor({
  image,
  focal,
  setFocal,
  fit,
  setFit,
  onRemove,
  onReplace,
}: {
  image: ComposerAsset;
  focal: { x: number; y: number };
  setFocal: (f: { x: number; y: number }) => void;
  fit: ImageFit;
  setFit: (f: ImageFit) => void;
  onRemove: () => void;
  onReplace: (a: ComposerAsset) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const advice = image.width ? sizeAdvice(image.width, image.height).note : null;

  const place = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setFocal({ x: clampPct(((e.clientX - r.left) / r.width) * 100), y: clampPct(((e.clientY - r.top) / r.height) * 100) });
  };
  const nudge = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    setFocal({ x: clampPct(focal.x + d[0]), y: clampPct(focal.y + d[1]) });
  };

  return (
    <div>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="Focal point: the part of the picture every crop keeps. Arrow keys move it."
        aria-valuetext={`${focal.x}% across, ${focal.y}% down`}
        aria-valuenow={focal.x}
        aria-valuemin={0}
        aria-valuemax={100}
        onPointerDown={(e) => {
          if (fit === "contain") return;
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          place(e);
        }}
        onPointerMove={(e) => dragging.current && place(e)}
        onPointerUp={() => (dragging.current = false)}
        onKeyDown={nudge}
        className={cn(
          "relative overflow-hidden rounded-2xl border border-[#E3E4EE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#282B59]",
          fit === "cover" ? "cursor-crosshair touch-none" : "cursor-default",
        )}
        style={{ backgroundColor: image.dominant }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- the advertiser's own upload, private preview */}
        <img src={image.url} alt="" draggable={false} className="block max-h-80 w-full select-none object-contain" />
        {fit === "cover" && (
          <span
            aria-hidden
            className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#282B59]/40 shadow-[0_0_0_1px_rgba(27,29,58,0.5),0_4px_12px_rgba(27,29,58,0.35)]"
            style={{ left: `${focal.x}%`, top: `${focal.y}%` }}
          />
        )}
      </div>
      {advice && <p className="mt-2 text-xs text-amber-800">{advice}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-[#E3E4EE] bg-white p-1" role="radiogroup" aria-label="How the picture fills each shape">
          {([
            ["cover", "Fill and crop"],
            ["contain", "Show whole picture"],
          ] as const).map(([value, text]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={fit === value}
              onClick={() => setFit(value)}
              className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition-colors", fit === value ? "bg-[#282B59] text-white" : "text-[#4B4F6B] hover:text-[#1B1D3A]")}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <ReplaceButton onDone={onReplace} />
          <button type="button" onClick={onRemove} className={quietBtn}>
            <Trash2 className="size-4" aria-hidden /> Remove
          </button>
        </div>
      </div>

      <p className="mt-4 text-xs font-semibold text-[#1B1D3A]">Every shape PMRFP makes from it</p>
      <div className="mt-2 grid grid-cols-[1.91fr_1fr_0.8fr] items-end gap-3">
        {AD_RATIO_IDS.map((r) => (
          <figure key={r} className="min-w-0">
            <div className="overflow-hidden rounded-xl border border-[#E3E4EE]" style={{ aspectRatio: `${AD_RATIOS[r].w} / ${AD_RATIOS[r].h}`, backgroundColor: image.dominant }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- live crop preview of the advertiser's own upload */}
              <img src={image.url} alt="" draggable={false} className="block size-full" style={{ objectFit: fit, objectPosition: `${focal.x}% ${focal.y}%` }} />
            </div>
            <figcaption className="mt-1 text-[11px] leading-tight text-[#4B4F6B]">
              <span className="block font-semibold text-[#1B1D3A]">{AD_RATIOS[r].label}</span>
              {AD_RATIOS[r].use}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

function ReplaceButton({ onDone }: { onDone: (a: ComposerAsset) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  return (
    <span>
      <label htmlFor={id} className={cn(quietBtn, "cursor-pointer")}>
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {busy ? "Uploading…" : "Replace"}
      </label>
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="sr-only"
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          setError(null);
          const body = new FormData();
          body.set("file", file);
          body.set("kind", "image");
          try {
            const r = await fetch("/api/ads/assets", { method: "POST", body, credentials: "same-origin" });
            const j = (await r.json().catch(() => ({}))) as Partial<ComposerAsset> & { message?: string };
            if (!r.ok || !j.id || !j.url) setError(j.message ?? "The upload failed.");
            else onDone({ id: j.id, url: j.url, width: j.width ?? 0, height: j.height ?? 0, dominant: j.dominant ?? "#f5f5fa" });
          } catch {
            setError("The upload failed.");
          } finally {
            setBusy(false);
          }
        }}
      />
      {error && <span role="alert" className="mt-1 block text-xs text-red-700">{error}</span>}
    </span>
  );
}

function TagEditor({ tags, setTags, problems }: { tags: LinkTag[]; setTags: (t: LinkTag[]) => void; problems: { index: number | null; problem: keyof typeof LINK_TAG_TEXT }[] }) {
  const lastValue = useRef<number | null>(null);
  const visible = tags.filter(([k, v]) => k || v);
  // Problems are indexed over non-empty rows; map them back to row positions.
  const rowOf = (i: number) => {
    let seen = -1;
    return tags.findIndex(([k, v]) => (k || v ? ++seen === i : false));
  };
  const rowProblems = new Map<number, string[]>();
  const general: string[] = [];
  for (const p of problems) {
    if (p.index === null) general.push(LINK_TAG_TEXT[p.problem]);
    else {
      const row = rowOf(p.index);
      rowProblems.set(row, [...(rowProblems.get(row) ?? []), LINK_TAG_TEXT[p.problem]]);
    }
  }
  const set = (i: number, part: 0 | 1, value: string) => setTags(tags.map((t, j) => (j === i ? ((part === 0 ? [value, t[1]] : [t[0], value]) as LinkTag) : t)));
  const insert = (macro: string) => {
    const i = lastValue.current ?? tags.length - 1;
    if (i < 0 || !tags[i]) return setTags([...tags, ["", `{${macro}}`]]);
    set(i, 1, `${tags[i][1]}{${macro}}`);
  };

  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className={label}>Your tags</p>
        <span className="text-xs text-[#4B4F6B]">Affiliate or partner ids, sub-ids, your own utm_ tags</span>
      </div>
      {tags.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2">
          {tags.map(([k, v], i) => (
            <li key={i}>
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2">
                <input aria-label={`Tag ${i + 1} name`} value={k} onChange={(e) => set(i, 0, e.target.value)} placeholder="ref" className={cn(field, "mt-0 font-mono text-xs")} />
                <input
                  aria-label={`Tag ${i + 1} value`}
                  value={v}
                  onFocus={() => (lastValue.current = i)}
                  onChange={(e) => set(i, 1, e.target.value)}
                  placeholder="pmrfp-{region}"
                  className={cn(field, "mt-0 font-mono text-xs")}
                  aria-invalid={rowProblems.has(i)}
                />
                <button type="button" aria-label={`Remove tag ${i + 1}`} onClick={() => setTags(tags.filter((_, j) => j !== i))} className="flex size-9 items-center justify-center rounded-full text-[#4B4F6B] transition-colors hover:bg-[#F5F5FA] hover:text-[#1B1D3A]">
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              {rowProblems.get(i)?.map((m) => <p key={m} className="mt-1 text-xs text-red-700">{m}</p>)}
            </li>
          ))}
        </ul>
      )}
      {general.map((m) => <p key={m} role="alert" className="mt-1 text-xs text-red-700">{m}</p>)}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" disabled={visible.length >= MAX_LINK_TAGS} onClick={() => setTags([...tags, ["", ""]])} className={quietBtn}>
          <Plus className="size-4" aria-hidden /> Add a tag
        </button>
        {tags.length > 0 && (
          <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B4F6B]">
            Insert:
            {(Object.keys(TAG_MACROS) as TagMacro[]).map((m) => (
              <button key={m} type="button" title={TAG_MACROS[m]} onClick={() => insert(m)} className="rounded-full bg-[#F5F5FA] px-2 py-0.5 font-mono text-[11px] text-[#282B59] transition-colors hover:bg-[#E3E4EE]">
                {`{${m}}`}
              </button>
            ))}
          </span>
        )}
      </div>
      <p className={hint}>Tags are added to your own link. Links through another site (affiliate redirect links) are not allowed, so visitors always land on your domain.</p>
    </div>
  );
}
