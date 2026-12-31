import Link from "@/i18n/link";
import { LogoMark } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";
import { getLang } from "@/i18n/server";

const TEXT = {
  en: { title: "This page doesn't exist", body: "The link may be old, or the job may have been taken down. Try one of these:", home: "Home", rfps: "Open RFPs", directory: "Find a contractor", contact: "Tell us what's missing" },
  fr: { title: "Cette page n'existe pas", body: "Le lien est peut-être ancien, ou le projet a été retiré. Essayez plutôt :", home: "Accueil", rfps: "Appels d'offres ouverts", directory: "Trouver un entrepreneur", contact: "Dites-nous ce qui manque" },
  es: { title: "Esta página no existe", body: "Puede que el enlace sea antiguo o que el proyecto se haya retirado. Pruebe con una de estas:", home: "Inicio", rfps: "Licitaciones abiertas", directory: "Encontrar un contratista", contact: "Díganos qué falta" },
} as const;

/** What a visitor sees at an address that doesn't exist, answered with a 404. Next adds "noindex" itself. */
export default function NotFound() {
  const t = TEXT[getLang()] ?? TEXT.en;
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center gap-4 px-6 py-16">
      <Link href="/" aria-label={`PMRFP: ${t.home}`} className="w-fit"><LogoMark className="size-10" /></Link>
      <h1 className="text-2xl font-semibold text-balance">{t.title}</h1>
      <p className="text-muted-foreground">{t.body}</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/rfps" className={buttonVariants()}>{t.rfps}</Link>
        <Link href="/directory" className={buttonVariants({ variant: "outline" })}>{t.directory}</Link>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>{t.home}</Link>
      </div>
      <p className="text-sm"><Link href="/contact" className="underline">{t.contact}</Link></p>
    </main>
  );
}
