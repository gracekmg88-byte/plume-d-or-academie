import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Flag, Loader2, MessageCircle, MessageSquare, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import { cn } from "@/lib/utils";

type Kind = "chat" | "comment";

interface Item {
  id: string;
  kind: Kind;
  user_id: string;
  user_name: string;
  content: string;
  created_at: string;
  publication_id?: string;
  publication_title?: string | null;
}

interface Report {
  id: string;
  kind: Kind;
  target_id: string;
  publication_id: string | null;
  reason: string | null;
  target_user_name: string | null;
  content_snapshot: string | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
  reporter_name: string | null;
  still_exists: boolean;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const when = (d: string) => format(new Date(d), "d MMM yyyy · HH:mm", { locale: fr });

async function audit(action: string, table: string, record: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from("audit_log").insert({
    user_id: user.id, action, table_name: table, record_id: record, old_value: null, new_value: null,
  });
}

/** Modération du chat communautaire et des commentaires : signalements, recherche, suppression. */
export default function AdminModeration() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("reports");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-moderation"],
    queryFn: async () => {
      const [chat, comments, reports, profiles] = await Promise.all([
        supabase.from("chat_messages").select("id,user_id,user_name,content,created_at").order("created_at", { ascending: false }).limit(1000),
        supabase.from("comments").select("id,user_id,user_name,content,created_at,publication_id,publications(title)").order("created_at", { ascending: false }).limit(1000),
        supabase.from("content_reports").select("*").order("created_at", { ascending: false }).limit(500),
        supabase.from("user_profiles").select("user_id,full_name"),
      ]);
      if (chat.error) throw chat.error;
      if (comments.error) throw comments.error;
      if (reports.error) throw reports.error;
      const names = new Map((profiles.data ?? []).map((p) => [p.user_id, p.full_name]));
      const chatItems: Item[] = (chat.data ?? []).map((m) => ({ ...m, kind: "chat" as const }));
      const commentItems: Item[] = (comments.data ?? []).map((c) => ({
        id: c.id, kind: "comment" as const, user_id: c.user_id, user_name: c.user_name, content: c.content,
        created_at: c.created_at, publication_id: c.publication_id,
        publication_title: (c as unknown as { publications?: { title?: string } | null }).publications?.title ?? null,
      }));
      const existing = new Set([...chatItems, ...commentItems].map((i) => i.id));
      const reportRows: Report[] = (reports.data ?? []).map((r) => ({
        ...(r as Omit<Report, "reporter_name" | "still_exists">),
        kind: r.kind as Kind,
        reporter_name: names.get(r.reporter_id) ?? null,
        still_exists: existing.has(r.target_id),
      }));
      return { chatItems, commentItems, reportRows };
    },
  });

  const remove = useMutation({
    mutationFn: async ({ kind, ids }: { kind: Kind; ids: string[] }) => {
      const table = kind === "chat" ? "chat_messages" : "comments";
      const { data: deleted, error } = await supabase.from(table).delete().in("id", ids).select("id");
      if (error) throw error;
      const n = deleted?.length ?? 0;
      if (n) await audit(kind === "chat" ? "Messages du chat supprimés" : "Commentaires supprimés", table, n === 1 ? deleted![0].id : `${n} éléments`);
      return n;
    },
    onSuccess: (n, { ids }) => {
      if (n < ids.length) toast.warning(`${n} supprimé(s) sur ${ids.length}.`);
      else toast.success(n > 1 ? `${n} éléments supprimés.` : "Supprimé.");
      qc.invalidateQueries({ queryKey: ["admin-moderation"] });
      qc.invalidateQueries({ queryKey: ["admin-open-reports"] });
      qc.invalidateQueries({ queryKey: ["comments"] });
    },
    onError: () => toast.error("La suppression a échoué."),
  });

  const resolve = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from("content_reports")
        .update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: user?.id ?? null })
        .in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Signalement classé.");
      qc.invalidateQueries({ queryKey: ["admin-moderation"] });
      qc.invalidateQueries({ queryKey: ["admin-open-reports"] });
    },
    onError: () => toast.error("La modification a échoué."),
  });

  const openReports = data?.reportRows.filter((r) => r.status === "open") ?? [];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/40 bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex items-center gap-4">
          <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE}>
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-2" />Dashboard</Button>
          </Link>
          <h1 className="text-xl font-bold">Chat et commentaires</h1>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 space-y-5 max-w-5xl">
        <p className="text-sm text-muted-foreground">
          Signalements des lecteurs, recherche et suppression. Anti-spam actif : chat 1 message / 8 s
          (20 / 10 min), commentaires 1 / 30 s (10 / heure). Notification du chat aux lecteurs : seulement
          pour le premier message après 30 minutes de calme.
        </p>

        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : !data ? (
          <p className="text-sm text-destructive">Chargement impossible. Rechargez la page.</p>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="reports" className="gap-1.5">
                <Flag className="h-4 w-4" />Signalements
                {openReports.length > 0 && <Badge variant="destructive" className="ml-1 h-5 px-1.5">{openReports.length}</Badge>}
              </TabsTrigger>
              <TabsTrigger value="chat" className="gap-1.5"><MessageCircle className="h-4 w-4" />Chat ({data.chatItems.length})</TabsTrigger>
              <TabsTrigger value="comments" className="gap-1.5"><MessageSquare className="h-4 w-4" />Commentaires ({data.commentItems.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="reports" className="mt-4">
              <ReportsList
                reports={data.reportRows}
                busy={remove.isPending || resolve.isPending}
                onResolve={(id) => resolve.mutate([id])}
                onDelete={(r) => remove.mutate({ kind: r.kind, ids: [r.target_id] })}
              />
            </TabsContent>
            <TabsContent value="chat" className="mt-4">
              <ItemsList items={data.chatItems} kind="chat" busy={remove.isPending} onDelete={(ids) => remove.mutate({ kind: "chat", ids })} />
            </TabsContent>
            <TabsContent value="comments" className="mt-4">
              <ItemsList items={data.commentItems} kind="comment" busy={remove.isPending} onDelete={(ids) => remove.mutate({ kind: "comment", ids })} />
            </TabsContent>
          </Tabs>
        )}
      </main>
    </div>
  );
}

function ReportsList({ reports, busy, onResolve, onDelete }: {
  reports: Report[];
  busy: boolean;
  onResolve: (id: string) => void;
  onDelete: (r: Report) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState<Report | null>(null);
  const rows = showAll ? reports : reports.filter((r) => r.status === "open");

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button size="sm" variant={showAll ? "outline" : "default"} onClick={() => setShowAll(false)}>À traiter</Button>
        <Button size="sm" variant={showAll ? "default" : "outline"} onClick={() => setShowAll(true)}>Tous ({reports.length})</Button>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <CheckCircle2 className="h-8 w-8 mx-auto mb-2 text-emerald-600/60" />
          {showAll ? "Aucun signalement pour le moment." : "Aucun signalement à traiter."}
        </div>
      ) : rows.map((r) => (
        <div key={r.id} className={cn("rounded-xl border bg-card p-4 space-y-2", r.status === "open" && "border-amber-500/50")}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline">{r.kind === "chat" ? "Chat" : "Commentaire"}</Badge>
            {r.status === "open" ? <Badge className="bg-amber-500 hover:bg-amber-500">À traiter</Badge> : <Badge variant="secondary">Classé</Badge>}
            <span>Signalé le {when(r.created_at)} par {r.reporter_name || "un lecteur"}</span>
            {!r.still_exists && <span className="text-destructive">· contenu supprimé</span>}
          </div>
          <div className="rounded-lg bg-muted/40 p-3 text-sm">
            <p className="text-xs font-semibold text-primary mb-1">{r.target_user_name || "Lecteur"}</p>
            <p className="whitespace-pre-wrap break-words">{r.content_snapshot}</p>
          </div>
          {r.reason && <p className="text-sm"><span className="text-muted-foreground">Motif :</span> {r.reason}</p>}
          <div className="flex flex-wrap gap-2">
            {r.kind === "comment" && r.publication_id && r.still_exists && (
              <Button size="sm" variant="ghost" asChild><Link to={`/publication/${r.publication_id}`}>Voir l'ouvrage</Link></Button>
            )}
            {r.kind === "chat" && r.still_exists && (
              <Button size="sm" variant="ghost" asChild><Link to="/chat">Voir le chat</Link></Button>
            )}
            {r.status === "open" && (
              <>
                {r.still_exists && (
                  <Button size="sm" variant="destructive" className="gap-1.5" disabled={busy} onClick={() => setConfirm(r)}>
                    <Trash2 className="h-4 w-4" />Supprimer le contenu
                  </Button>
                )}
                <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={() => onResolve(r.id)}>
                  <CheckCircle2 className="h-4 w-4" />{r.still_exists ? "Garder (rien à reprocher)" : "Classer"}
                </Button>
              </>
            )}
          </div>
        </div>
      ))}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce contenu ?</AlertDialogTitle>
            <AlertDialogDescription>Il disparaîtra pour tous les lecteurs et le signalement sera classé.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (confirm) onDelete(confirm); setConfirm(null); }}>
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ItemsList({ items, kind, busy, onDelete }: {
  items: Item[];
  kind: Kind;
  busy: boolean;
  onDelete: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const rows = useMemo(() => {
    const n = normalize(q.trim());
    if (!n) return items;
    return items.filter((i) => normalize(`${i.user_name} ${i.content} ${i.publication_title ?? ""}`).includes(n));
  }, [items, q]);
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next);
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} className="pl-9"
          placeholder={kind === "chat" ? "Chercher un nom ou un mot…" : "Chercher un nom, un mot ou un ouvrage…"} />
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 p-3">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <Checkbox checked={allSelected}
            onCheckedChange={(v) => setSelected(v ? new Set([...selected, ...rows.map((r) => r.id)]) : new Set([...selected].filter((id) => !rows.some((r) => r.id === id))))} />
          Tout sélectionner ({rows.length})
        </label>
        <span className="text-sm text-muted-foreground">{selected.size} sélectionné(s)</span>
        <Button size="sm" variant="destructive" className="ml-auto gap-1.5" disabled={!selected.size || busy}
          onClick={() => setConfirm([...selected])}>
          <Trash2 className="h-4 w-4" />Supprimer la sélection
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{q ? "Aucun résultat." : "Rien pour le moment."}</p>
      ) : (
        <div className="divide-y rounded-xl border bg-card">
          {rows.map((i) => (
            <div key={i.id} className="flex items-start gap-3 p-3">
              <Checkbox className="mt-1" checked={selected.has(i.id)} onCheckedChange={(v) => toggle(i.id, !!v)} aria-label="Sélectionner" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{i.user_name || "Lecteur"}</span>
                  <span>{when(i.created_at)}</span>
                  {i.publication_id && (
                    <Link to={`/publication/${i.publication_id}`} className="text-primary hover:underline truncate max-w-[16rem]">
                      {i.publication_title ?? "Ouvrage"}
                    </Link>
                  )}
                </div>
                <p className="text-sm whitespace-pre-wrap break-words mt-0.5">{i.content}</p>
              </div>
              <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                disabled={busy} onClick={() => setConfirm([i.id])} aria-label="Supprimer">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer {confirm && confirm.length > 1 ? `${confirm.length} éléments` : kind === "chat" ? "ce message" : "ce commentaire"} ?
            </AlertDialogTitle>
            <AlertDialogDescription>Suppression définitive, pour tous les lecteurs.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (confirm) { onDelete(confirm); setSelected(new Set([...selected].filter((id) => !confirm.includes(id)))); }
                setConfirm(null);
              }}>
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
