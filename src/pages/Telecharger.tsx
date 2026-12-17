// Page publique d'un lien de téléchargement à usage unique : /telecharger/<jeton>.
// L'ouverture de la page ne consomme pas le lien (aperçus WhatsApp, Gmail…) ; seul le bouton
// « Télécharger » le fait, via la fonction serveur download-once.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Download, FileText, Loader2 } from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type Info = { status: "ok" | "used" | "expired" | "revoked"; title: string | null; author: string | null } | null;

const MESSAGES: Record<string, string> = {
  used: "Ce lien a déjà été utilisé. Chaque lien de téléchargement ne fonctionne qu'une seule fois.",
  expired: "Ce lien a expiré.",
  revoked: "Ce lien a été désactivé par l'administration.",
  invalid: "Ce lien n'existe pas ou est incomplet.",
  missing: "Le document est introuvable.",
  error: "Une erreur est survenue. Réessayez dans un instant.",
};

export default function Telecharger() {
  const { token = "" } = useParams();
  const [info, setInfo] = useState<Info | undefined>(undefined);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!/^[0-9a-f]{64}$/i.test(token)) { setInfo(null); return; }
      const { data, error } = await supabase.rpc("download_link_info", { _token: token.toLowerCase() });
      if (cancelled) return;
      if (error) { setError(MESSAGES.error); setInfo(null); return; }
      const row = data?.[0];
      setInfo(row ? { status: row.status as "ok", title: row.title, author: row.author } : null);
    })();
    return () => { cancelled = true; };
  }, [token]);

  const download = async () => {
    setState("busy");
    setError(null);
    const { data, error: fnErr } = await supabase.functions.invoke("download-once", { body: { token: token.toLowerCase() } });
    if (fnErr || !data?.url) {
      let code = "error";
      try {
        const body = await (fnErr as { context?: Response })?.context?.json();
        code = body?.code ?? code;
      } catch { /* corps illisible */ }
      setError(MESSAGES[code] ?? MESSAGES.error);
      setState("error");
      if (code === "used" || code === "expired" || code === "revoked") setInfo((i) => (i ? { ...i, status: code as "used" | "expired" | "revoked" } : i));
      return;
    }
    // Le lien temporaire (2 min) déclenche le téléchargement du PDF.
    window.location.href = data.url as string;
    setState("done");
  };

  const unusable = info === null || (info && info.status !== "ok");

  return (
    <Layout>
      <SEO title="Téléchargement" description="Téléchargement d'un document de KMG Bibliothèque." path={`/telecharger`} noindex />
      <div className="container max-w-lg py-12 md:py-20">
        <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          {info === undefined ? (
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
          ) : state === "done" ? (
            <>
              <CheckCircle2 className="h-12 w-12 mx-auto text-emerald-600 mb-4" />
              <h1 className="font-serif text-2xl font-bold mb-2">Téléchargement lancé</h1>
              <p className="text-sm text-muted-foreground">
                Le document s'enregistre sur votre appareil. Ce lien est maintenant désactivé.
              </p>
            </>
          ) : unusable ? (
            <>
              <AlertTriangle className="h-12 w-12 mx-auto text-amber-600 mb-4" />
              <h1 className="font-serif text-2xl font-bold mb-2">Lien indisponible</h1>
              <p className="text-sm text-muted-foreground">{error ?? MESSAGES[info?.status ?? "invalid"]}</p>
            </>
          ) : (
            <>
              <FileText className="h-12 w-12 mx-auto text-primary mb-4" />
              <h1 className="font-serif text-2xl font-bold mb-1">{info!.title}</h1>
              {info!.author && <p className="text-sm text-muted-foreground mb-4">{info!.author}</p>}
              <p className="text-sm text-muted-foreground mb-6">
                Ce lien de téléchargement ne fonctionne qu'<strong>une seule fois</strong>.
              </p>
              <Button size="lg" className="gap-2" onClick={download} disabled={state === "busy"}>
                {state === "busy" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />}
                Télécharger le document
              </Button>
              {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
            </>
          )}
          <div className="mt-8">
            <Link to="/bibliotheque" className="text-sm text-primary hover:underline">Découvrir la bibliothèque KMG</Link>
          </div>
        </div>
      </div>
    </Layout>
  );
}
