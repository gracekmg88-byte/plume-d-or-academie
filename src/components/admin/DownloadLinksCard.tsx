// Liste des liens de téléchargement à usage unique (Admin → Téléchargements).
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Ban, Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { linkState, useDownloadLinks, useRevokeDownloadLink, type DownloadLinkState } from "@/hooks/useDownloadLinks";

const LABEL: Record<DownloadLinkState, { text: string; cls: string }> = {
  unused: { text: "Pas encore utilisé", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-400" },
  used: { text: "Utilisé", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  expired: { text: "Expiré", cls: "bg-muted text-muted-foreground" },
  revoked: { text: "Désactivé", cls: "bg-destructive/15 text-destructive" },
};
const when = (d: string) => format(new Date(d), "d MMM yyyy · HH:mm", { locale: fr });

export function DownloadLinksCard() {
  const { data = [], isLoading } = useDownloadLinks();
  const revoke = useRevokeDownloadLink();

  return (
    <section className="rounded-xl border bg-card p-4 space-y-3">
      <div>
        <h2 className="font-semibold flex items-center gap-2"><Link2 className="h-4 w-4 text-primary" />Liens à usage unique</h2>
        <p className="text-sm text-muted-foreground">
          Créés avec le bouton <Link2 className="inline h-3.5 w-3.5" /> du tableau de bord ou de la liste ci-dessous. Chaque lien
          ne permet qu'un seul téléchargement (même si le document est bloqué ici) et expire après 7 jours s'il n'est pas utilisé.
        </p>
      </div>
      {isLoading ? (
        <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
      ) : data.length === 0 ? (
        <p className="text-sm text-muted-foreground py-2">Aucun lien créé pour le moment.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.slice(0, 30).map((l) => {
            const st = linkState(l);
            return (
              <li key={l.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{l.publication_title ?? "Document supprimé"}</div>
                  <div className="text-xs text-muted-foreground">
                    Créé le {when(l.created_at)}
                    {l.used_at ? ` · téléchargé le ${when(l.used_at)}` : st === "unused" ? ` · expire le ${when(l.expires_at)}` : ""}
                  </div>
                </div>
                <Badge className={`border-0 text-[11px] ${LABEL[st].cls}`}>{LABEL[st].text}</Badge>
                {st === "unused" && (
                  <Button size="sm" variant="ghost" className="gap-1 text-destructive" disabled={revoke.isPending}
                    onClick={() => revoke.mutate(l.id, { onSuccess: () => toast.success("Lien désactivé."), onError: () => toast.error("Échec.") })}>
                    <Ban className="h-3.5 w-3.5" />Désactiver
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
