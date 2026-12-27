import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowLeft, Globe2, Loader2, Monitor, RefreshCw, Smartphone, Tablet, UserRound, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface VisitorStats {
  days: number;
  totals: { visitors: number; views: number; sessions: number; members: number; today_visitors: number; today_views: number };
  daily: { day: string; visitors: number; views: number }[];
  pages: { path: string; views: number; visitors: number; title: string | null }[];
  referrers: { source: string; visitors: number }[];
  countries: { country: string; visitors: number }[];
  devices: { device: "mobile" | "tablet" | "desktop"; platform: "web" | "android" | "ios"; visitors: number }[];
  members: { user_id: string; last_visit: string; views: number; name: string | null; email: string | null }[];
  recent: { created_at: string; path: string; country: string | null; device: string; platform: string; referrer_host: string | null; visitor: string; member: string | null; title: string | null }[];
}

const PERIODS = [7, 30, 90] as const;

const PAGE_NAMES: Record<string, string> = {
  "/": "Accueil", "/bibliotheque": "Bibliothèque", "/a-propos": "À propos", "/contact": "Contact", "/chat": "Chat",
  "/abonnement": "Abonnement", "/abonnement/payer": "Paiement Premium", "/auth": "Connexion", "/profil": "Profil",
  "/catalogue": "Catalogue", "/depot-memoire": "Déposer", "/espace-auteur": "Espace auteur", "/guide-auteur": "Guide auteur", "/partenariat-universites": "Partenariat universités",
  "/confidentialite": "Confidentialité", "/telecharger": "Télécharger l'application", "/profil/notes": "Mes notes",
};

export function pageLabel(path: string, title: string | null): string {
  if (title) return title.trim();
  if (PAGE_NAMES[path]) return PAGE_NAMES[path];
  const author = /^\/auteur\/(.+)$/.exec(path);
  if (author) return `Auteur : ${decodeURIComponent(author[1]).replace(/-/g, " ")}`;
  return path;
}

const regionNames = (() => {
  try { return new Intl.DisplayNames(["fr"], { type: "region" }); } catch { return null; }
})();
export function countryLabel(code: string | null): string {
  if (!code || code === "??" || code === "XX" || code === "T1") return "Inconnu";
  try { return regionNames?.of(code) ?? code; } catch { return code; }
}

const SOURCE_NAMES: Record<string, string> = {
  direct: "Accès direct (adresse tapée, favori, application)",
  "google.com": "Google", "bing.com": "Bing", "facebook.com": "Facebook", "instagram.com": "Instagram",
  "t.co": "X (Twitter)", "linkedin.com": "LinkedIn", "youtube.com": "YouTube", "wa.me": "WhatsApp", "web.whatsapp.com": "WhatsApp",
};
const sourceLabel = (s: string) => SOURCE_NAMES[s] ?? (s.startsWith("google.") ? "Google" : s);

const DEVICE = {
  mobile: { label: "Téléphone", icon: Smartphone },
  tablet: { label: "Tablette", icon: Tablet },
  desktop: { label: "Ordinateur", icon: Monitor },
} as const;
const PLATFORM = { web: "site", android: "appli Android", ios: "appli iPhone" } as const;

const when = (iso: string) => format(parseISO(iso), "d MMM à HH:mm", { locale: fr });

function useVisitorStats(days: number) {
  return useQuery({
    queryKey: ["admin-visitor-stats", days],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_visitor_stats", { _days: days });
      if (error) throw error;
      return data as unknown as VisitorStats;
    },
  });
}

/** Visiteurs par jour : une barre par jour, valeur au survol, tableau des chiffres juste en dessous. */
function DailyChart({ daily }: { daily: VisitorStats["daily"] }) {
  const max = Math.max(1, ...daily.map((d) => d.visitors));
  return (
    <figure>
      <div className="flex h-40 items-end gap-[2px] border-b border-border" role="img" aria-label="Visiteurs par jour">
        {daily.map((d) => (
          <div key={d.day} className="group relative flex h-full flex-1 items-end">
            <div
              className="w-full rounded-t bg-primary/80 group-hover:bg-primary"
              style={{ height: `${Math.max(d.visitors ? 3 : 0, (d.visitors / max) * 100)}%` }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow group-hover:block">
              {format(parseISO(d.day), "EEE d MMM", { locale: fr })} : <b>{d.visitors}</b> visiteur{d.visitors > 1 ? "s" : ""}, {d.views} page{d.views > 1 ? "s" : ""}
            </div>
          </div>
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{daily[0] && format(parseISO(daily[0].day), "d MMM", { locale: fr })}</span>
        <span>max. {max} visiteurs / jour</span>
        <span>{daily.at(-1) && format(parseISO(daily.at(-1)!.day), "d MMM", { locale: fr })}</span>
      </figcaption>
    </figure>
  );
}

function ShareList({ rows }: { rows: { label: string; value: number }[] }) {
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  if (!rows.length) return <p className="text-sm text-muted-foreground">Pas encore de données.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between gap-3"><span className="truncate">{r.label}</span><span className="tabular-nums text-muted-foreground">{r.value}</span></div>
          <div className="mt-1 h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary/70" style={{ width: `${(r.value / total) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export default function AdminVisitors() {
  const [days, setDays] = useState<number>(30);
  const { data, isLoading, isError, refetch, isFetching } = useVisitorStats(days);
  const t = data?.totals;
  const figures = t ? ([
    ["Visiteurs aujourd'hui", t.today_visitors], ["Pages vues aujourd'hui", t.today_views],
    [`Visiteurs (${days} j)`, t.visitors], [`Pages vues (${days} j)`, t.views], [`Membres connectés (${days} j)`, t.members],
  ] as const) : [];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/40 bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex flex-wrap items-center gap-3">
          <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE}>
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-2" />Dashboard</Button>
          </Link>
          <h1 className="text-xl font-bold flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Visiteurs</h1>
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {PERIODS.map((p) => (
              <Button key={p} size="sm" variant={days === p ? "default" : "outline"} onClick={() => setDays(p)}>{p} jours</Button>
            ))}
            <Button size="icon" variant="ghost" aria-label="Actualiser" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 space-y-5 max-w-6xl">
        <p className="text-sm text-muted-foreground">
          Qui visite la bibliothèque, sur le site et dans l'application. Les visiteurs sans compte restent anonymes
          (un numéro tiré au hasard par appareil, sans adresse IP) ; pour les membres connectés, leur nom s'affiche.
          Les robots des moteurs de recherche et les pages d'administration ne sont pas comptés.
        </p>

        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : isError || !data ? (
          <p className="rounded-lg border border-destructive/40 p-4 text-sm">Impossible de charger les visites. Réessayez avec le bouton Actualiser.</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {figures.map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border bg-card p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-2xl font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>

            <Card>
              <CardHeader><CardTitle className="text-base">Visiteurs par jour</CardTitle></CardHeader>
              <CardContent><DailyChart daily={data.daily} /></CardContent>
            </Card>

            <div className="grid gap-5 md:grid-cols-3 [&>*]:min-w-0">
              <Card>
                <CardHeader><CardTitle className="text-base flex items-center gap-2"><Globe2 className="h-4 w-4" /> Pays</CardTitle></CardHeader>
                <CardContent><ShareList rows={data.countries.map((c) => ({ label: countryLabel(c.country), value: c.visitors }))} /></CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">D'où ils viennent</CardTitle></CardHeader>
                <CardContent><ShareList rows={data.referrers.map((r) => ({ label: sourceLabel(r.source), value: r.visitors }))} /></CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">Appareils</CardTitle></CardHeader>
                <CardContent>
                  <ShareList rows={data.devices.map((d) => ({ label: `${DEVICE[d.device]?.label ?? d.device} (${PLATFORM[d.platform] ?? d.platform})`, value: d.visitors }))} />
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle className="text-base">Pages et livres les plus vus</CardTitle></CardHeader>
              <CardContent>
                <Table className="min-w-[22rem]">
                  <TableHeader>
                    <TableRow><TableHead>Page</TableHead><TableHead className="text-right">Vues</TableHead><TableHead className="text-right">Visiteurs</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.pages.length === 0 && <TableRow><TableCell colSpan={3} className="text-muted-foreground">Pas encore de visites.</TableCell></TableRow>}
                    {data.pages.map((p) => (
                      <TableRow key={p.path}>
                        <TableCell><a href={p.path} target="_blank" rel="noopener noreferrer" className="hover:underline">{pageLabel(p.path, p.title)}</a></TableCell>
                        <TableCell className="text-right tabular-nums">{p.views}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.visitors}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* min-w-0 : sinon la carte prend la largeur du tableau, sort de l'écran et ne défile plus (téléphone). */}
            <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
              <Card>
                <CardHeader><CardTitle className="text-base flex items-center gap-2"><UserRound className="h-4 w-4" /> Membres venus récemment</CardTitle></CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Membre</TableHead><TableHead>Dernière visite</TableHead><TableHead className="text-right">Pages</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.members.length === 0 && <TableRow><TableCell colSpan={3} className="text-muted-foreground">Aucun membre connecté sur la période.</TableCell></TableRow>}
                      {data.members.map((m) => (
                        <TableRow key={m.user_id}>
                          <TableCell>
                            <div className="font-medium">{m.name || "Membre"}</div>
                            {m.email && <div className="text-xs text-muted-foreground">{m.email}</div>}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{when(m.last_visit)}</TableCell>
                          <TableCell className="text-right tabular-nums">{m.views}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Dernières pages vues</CardTitle></CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Quand</TableHead><TableHead>Qui</TableHead><TableHead>Page</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.recent.length === 0 && <TableRow><TableCell colSpan={3} className="text-muted-foreground">Pas encore de visites.</TableCell></TableRow>}
                      {data.recent.map((r, i) => {
                        const D = DEVICE[r.device as keyof typeof DEVICE]?.icon ?? Monitor;
                        return (
                          <TableRow key={`${r.created_at}-${i}`}>
                            <TableCell className="whitespace-nowrap text-xs">{when(r.created_at)}</TableCell>
                            <TableCell className="text-xs">
                              <div className="flex items-center gap-1"><D className="h-3 w-3 shrink-0" />{r.member || `Visiteur ${r.visitor}`}</div>
                              <div className="text-muted-foreground">{countryLabel(r.country)}{r.referrer_host ? ` · via ${sourceLabel(r.referrer_host)}` : ""}</div>
                            </TableCell>
                            <TableCell className="text-xs min-w-[12rem]" title={r.path}>{pageLabel(r.path, r.title)}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
