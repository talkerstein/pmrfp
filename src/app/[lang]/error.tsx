"use client";

/**
 * What a visitor sees when a page breaks, instead of Next's bare
 * "Application error: a client-side exception has occurred".
 *
 * The common case on the live site: a form opened before a deploy and sent
 * after it. Its action name no longer exists ("Server Action was not found"),
 * so the page says so plainly and offers a reload. The fixed form key in the
 * deploy (deploy/vps/check-action-key.mjs) makes this rare; this page covers
 * what is left (an action that moved, or the key not set yet). On Dec 8, 2026
 * a supplier sign-up stopped this way during back-to-back deploys.
 *
 * The strings live here rather than in an i18n namespace on purpose: an
 * error page must not depend on the provider that may be what broke
 * (useLang falls back to English without it; useT would throw).
 */
import { useEffect } from "react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useLang } from "@/i18n/provider";
import { Button } from "@/components/ui/button";

const TEXT = {
  en: {
    staleTitle: "This page was updated while you had it open",
    staleBody: "PMRFP just released an update, so this form could not be saved. Reload the page and try again. You may need to enter what you typed again.",
    title: "Something went wrong on this page",
    body: "Try again. If it keeps happening, reload the page.",
    retry: "Try again",
    reload: "Reload the page",
  },
  fr: {
    staleTitle: "Cette page a été mise à jour pendant que vous l'aviez ouverte",
    staleBody: "PMRFP vient de publier une mise à jour, alors ce formulaire n'a pas pu être enregistré. Rechargez la page et réessayez. Il faudra peut-être saisir de nouveau ce que vous aviez entré.",
    title: "Un problème est survenu sur cette page",
    body: "Réessayez. Si le problème persiste, rechargez la page.",
    retry: "Réessayer",
    reload: "Recharger la page",
  },
  es: {
    staleTitle: "Esta página se actualizó mientras la tenía abierta",
    staleBody: "PMRFP acaba de publicar una actualización, así que este formulario no se pudo guardar. Recargue la página e inténtelo de nuevo. Es posible que deba volver a escribir lo que ingresó.",
    title: "Algo salió mal en esta página",
    body: "Inténtelo de nuevo. Si sigue ocurriendo, recargue la página.",
    retry: "Reintentar",
    reload: "Recargar la página",
  },
} as const;

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = TEXT[useLang() as keyof typeof TEXT] ?? TEXT.en;
  const stale = unstable_isUnrecognizedActionError(error);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main role="alert" className="mx-auto flex min-h-[50vh] max-w-xl flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold text-balance">{stale ? t.staleTitle : t.title}</h1>
      <p className="text-muted-foreground">{stale ? t.staleBody : t.body}</p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>{t.reload}</Button>
        {!stale && (
          <Button variant="outline" onClick={() => retry()}>
            {t.retry}
          </Button>
        )}
      </div>
    </main>
  );
}
