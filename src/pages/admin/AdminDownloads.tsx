import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Download, Loader2, Lock, Search, Unlock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useDownloadSetting } from "@/hooks/useDownloadSetting";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import { cn } from "@/lib/utils";
import { DownloadLinksCard } from "@/components/admin/DownloadLinksCard";
import { ShareDownloadLinkButton } from "@/components/admin/ShareDownloadLinkButton";

interface Row {
  id: string;
  title: string;
  author: string;
  category: string;
  access_level: string;
  allow_download: boolean;
  downloads_count: number;
  is_published: boolean;
}

const TYPES: Record<string, string> = { livre: "Livre", memoire: "Mémoire", article: "Article", tfc: "TFC", these: "Thèse" };

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Section « Téléchargements » : autoriser ou bloquer le téléchargement de chaque document. */
export default function AdminDownloads() {
  const qc = useQueryClient();
  const { allowDownloads, isLoading: globalLoading, toggleDownload } = useDownloadSetting();
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [access, setAccess] = useState("all");
  const [state, setState] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data = [], isLoading } = useQuery({
    queryKey: ["admin-downloads"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("publications")
        .select("id, title, author, category, access_level, allow_download, downloads_count, is_published")
        .order("title");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const setAllowed = useMutation({
    mutationFn: async ({ ids, allow }: { ids: string[]; allow: boolean }) => {
      const { error } = await supabase.from("publications").update({ allow_download: allow }).in("id", ids);
      if (error) throw error;
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from("audit_log").insert({
          user_id: user.id,
          action: allow ? "Téléchargement autorisé" : "Téléchargement bloqué",
          table_name: "publications",
          record_id: ids.length === 1 ? ids[0] : `${ids.length} documents`,
          old_value: null,
          new_value: allow ? "true" : "false",
        });
      }
    },
    onMutate: async ({ ids, allow }) => {
      await qc.cancelQueries({ queryKey: ["admin-downloads"] });
      const prev = qc.getQueryData<Row[]>(["admin-downloads"]);
      const set = new Set(ids);
      qc.setQueryData<Row[]>(["admin-downloads"], (rows) => rows?.map((r) => (set.has(r.id) ? { ...r, allow_download: allow } : r)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["admin-downloads"], ctx.prev);
      toast.error("La modification n'a pas pu être enregistrée.");
    },
    onSuccess: (_d, { ids, allow }) => {
      toast.success(ids.length === 1
        ? (allow ? "Téléchargement autorisé" : "Téléchargement bloqué")
        : `${ids.length} documents ${allow ? "autorisés" : "bloqués"}`);
      setSelected(new Set());
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["admin-downloads"] });
      qc.invalidateQueries({ queryKey: ["publications"] });
      qc.invalidateQueries({ queryKey: ["publication"] });
    },
  });

  const rows = useMemo(() => {
    const nq = normalize(q.trim());
    return data.filter((r) =>
      (!nq || normalize(`${r.title} ${r.author}`).includes(nq)) &&
      (type === "all" || r.category === type) &&
      (access === "all" || r.access_level === access) &&
      (state === "all" || (state === "allowed") === r.allow_download));
  }, [data, q, type, access, state]);

  const allowedCount = data.filter((r) => r.allow_download).length;
  const types = useMemo(() => [...new Set(data.map((r) => r.category))], [data]);
  const allVisibleSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const toggleSel = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const chip = (active: boolean) => cn("rounded-full border px-3 py-1 text-xs", active ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted");

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/40 bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex items-center gap-4">
          <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE}>
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-2" />Dashboard</Button>
          </Link>
          <h1 className="text-xl font-bold">Téléchargements</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 space-y-5 max-w-5xl">
        <p className="text-sm text-muted-foreground">
          Choisissez les documents que les lecteurs peuvent télécharger. Le changement s'applique automatiquement, sur le
          site et dans les applications, dans la minute. Les documents Premium restent réservés aux abonnés.
        </p>

        {globalLoading ? (
          <div className="rounded-xl border bg-card p-4 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : (
        <div className={cn("rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between",
          allowDownloads ? "bg-card" : "border-destructive/40 bg-destructive/5")}>
          <div>
            <p className="font-medium flex items-center gap-2">
              {!allowDownloads && <AlertTriangle className="h-4 w-4 text-destructive" />}
              Arrêt d'urgence : {allowDownloads ? "téléchargements actifs" : "tous les téléchargements sont bloqués"}
            </p>
            <p className="text-sm text-muted-foreground">
              {allowDownloads
                ? "Seuls les documents autorisés ci-dessous peuvent être téléchargés. Désactivez pour tout bloquer d'un coup."
                : "Aucun document ne peut être téléchargé, quels que soient les réglages ci-dessous."}
            </p>
          </div>
          <Switch checked={allowDownloads} disabled={globalLoading || toggleDownload.isPending}
            aria-label="Activer les téléchargements"
            onCheckedChange={(v) => toggleDownload.mutate(v, {
              onSuccess: () => toast.success(v ? "Téléchargements réactivés" : "Tous les téléchargements sont bloqués"),
              onError: () => toast.error("Erreur lors de la mise à jour"),
            })} />
        </div>
        )}

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl border bg-card p-3"><div className="text-2xl font-bold">{data.length}</div><div className="text-xs text-muted-foreground">documents</div></div>
          <div className="rounded-xl border bg-card p-3"><div className="text-2xl font-bold text-emerald-600">{allowedCount}</div><div className="text-xs text-muted-foreground">autorisés</div></div>
          <div className="rounded-xl border bg-card p-3"><div className="text-2xl font-bold text-destructive">{data.length - allowedCount}</div><div className="text-xs text-muted-foreground">bloqués</div></div>
        </div>

        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Rechercher un titre ou un auteur" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={chip(type === "all")} onClick={() => setType("all")}>Tous types</button>
            {types.map((t) => <button key={t} className={chip(type === t)} onClick={() => setType(t)}>{TYPES[t] ?? t}</button>)}
            <span className="w-px bg-border mx-1" />
            <button className={chip(access === "all")} onClick={() => setAccess("all")}>Tout accès</button>
            <button className={chip(access === "free")} onClick={() => setAccess("free")}>Gratuit</button>
            <button className={chip(access === "premium")} onClick={() => setAccess("premium")}>Premium</button>
            <span className="w-px bg-border mx-1" />
            <button className={chip(state === "all")} onClick={() => setState("all")}>Tous états</button>
            <button className={chip(state === "allowed")} onClick={() => setState("allowed")}>Autorisés</button>
            <button className={chip(state === "blocked")} onClick={() => setState("blocked")}>Bloqués</button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 p-3">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <Checkbox checked={allVisibleSelected}
              onCheckedChange={(v) => setSelected(v ? new Set([...selected, ...rows.map((r) => r.id)]) : new Set([...selected].filter((id) => !rows.some((r) => r.id === id))))} />
            Tout sélectionner ({rows.length})
          </label>
          <span className="text-sm text-muted-foreground">{selected.size} sélectionné(s)</span>
          <div className="sm:ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="gap-1.5" disabled={!selected.size || setAllowed.isPending}
              onClick={() => setAllowed.mutate({ ids: [...selected], allow: true })}>
              <Unlock className="h-4 w-4" />Autoriser la sélection
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" disabled={!selected.size || setAllowed.isPending}
              onClick={() => setAllowed.mutate({ ids: [...selected], allow: false })}>
              <Lock className="h-4 w-4" />Bloquer la sélection
            </Button>
          </div>
        </div>

        <DownloadLinksCard />

        {isLoading ? (
          <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">Aucun document ne correspond.</div>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 p-3">
                <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleSel(r.id)} aria-label={`Sélectionner ${r.title}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm truncate">{r.title}</div>
                  <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                    <span className="truncate max-w-[14rem]">{r.author}</span>
                    <Badge variant="secondary" className="text-[10px] py-0">{TYPES[r.category] ?? r.category}</Badge>
                    {r.access_level === "premium" && <Badge className="text-[10px] py-0 border-0 bg-amber-500/15 text-amber-700 dark:text-amber-400">Premium</Badge>}
                    {!r.is_published && <Badge variant="outline" className="text-[10px] py-0">Non publié</Badge>}
                    <span className="flex items-center gap-1"><Download className="h-3 w-3" />{r.downloads_count ?? 0}</span>
                  </div>
                </div>
                <span className={cn("text-xs hidden sm:inline w-16 text-right", r.allow_download ? "text-emerald-600" : "text-destructive")}>
                  {r.allow_download ? "Autorisé" : "Bloqué"}
                </span>
                <ShareDownloadLinkButton publicationId={r.id} title={r.title} className="text-primary shrink-0" />
                <Switch checked={r.allow_download} disabled={setAllowed.isPending}
                  aria-label={`Téléchargement de ${r.title}`}
                  onCheckedChange={(v) => setAllowed.mutate({ ids: [r.id], allow: v })} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
