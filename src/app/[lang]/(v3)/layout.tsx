import "@/components/v3-pages/v3-pages.css";
import "@/components/v3-pages/landing.css";
import { V3Footer } from "@/components/home-v3/chrome";
import { chromeMessages } from "@/components/home-v3/chrome-shared";
import { CachedPlatformShell } from "@/components/platform/platform-shell-cached";
import { getDictionary } from "@/i18n/dictionaries";
import { setLangFrom } from "@/i18n/server";

/**
 * Every public page built on the v3 templates (pricing, winners, forum, jobs,
 * audience landings, sign-up, simple pages) inside the platform shell: the
 * new top bar, side menu and phone tab bar, then the site footer. The shell
 * is the cached kind, so these pages stay cacheable. The tender board and
 * the directory bring their own full shell (lib/platform/real-pages).
 */
export default async function V3Layout({ children, params }: { children: React.ReactNode; params: Promise<object> }) {
  const lang = await setLangFrom(params);
  return (
    <div className="pmrfp-v3">
      <CachedPlatformShell lang={lang}>{children}</CachedPlatformShell>
      <V3Footer t={chromeMessages(getDictionary(lang).homeV3)} lang={lang} />
    </div>
  );
}
