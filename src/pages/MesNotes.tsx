import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Bookmark, Copy, Download, Loader2, Search, StickyNote, Trash2 } from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMyAnnotations, type MyAnnotation } from "@/hooks/useAnnotations";
import { buildAllNotesText, buildWorkNotesText, notesFileName, type ExportedWork } from "@/lib/notes-export";
import { canDownloadTextFile, copyText, downloadTextFile } from "@/lib/notes-share";
import { buildPublicationPath } from "@/lib/slug";
import { SITE_URL } from "@/seo/pageSeo";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

interface WorkGroup {
  publicationId: string;
  work: ExportedWork;
  path: string | null;
  items: MyAnnotation[];
  notes: MyAnnotation[];
  bookmarks: MyAnnotation[];
  lastUpdate: string;
}

function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function MesNotes() {
  const { user, authReady } = useAuth();
  const { t } = useLanguage();
  const { data = [], isLoading, isError, refetch } = useMyAnnotations();
  const [query, setQuery] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const groups = useMemo<WorkGroup[]>(() => {
    const map = new Map<string, WorkGroup>();
    for (const a of data) {
      let g = map.get(a.publication_id);
      if (!g) {
        const pub = a.publications;
        const path = pub ? buildPublicationPath(pub) : null;
        g = {
          publicationId: a.publication_id,
          work: {
            title: pub?.title ?? t("mynotes.deletedWork"),
            author: pub?.author ?? null,
            year: pub?.publication_year ?? null,
            url: path ? `${SITE_URL}${path}` : null,
          },
          path,
          items: [],
          notes: [],
          bookmarks: [],
          lastUpdate: a.updated_at,
        };
        map.set(a.publication_id, g);
      }
      g.items.push(a);
      (a.kind === "bookmark" ? g.bookmarks : g.notes).push(a);
      if (a.updated_at > g.lastUpdate) g.lastUpdate = a.updated_at;
    }
    const byPage = (x: MyAnnotation, y: MyAnnotation) => x.page_number - y.page_number;
    return [...map.values()]
      .map((g) => ({ ...g, notes: g.notes.sort(byPage), bookmarks: g.bookmarks.sort(byPage) }))
      .sort((x, y) => y.lastUpdate.localeCompare(x.lastUpdate));
  }, [data, t]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return groups;
    return groups
      .map((g) => {
        const titleMatch = normalize(`${g.work.title} ${g.work.author ?? ""}`).includes(q);
        const notes = titleMatch ? g.notes : g.notes.filter((n) => normalize(n.content).includes(q));
        return { ...g, notes, bookmarks: titleMatch ? g.bookmarks : [] };
      })
      .filter((g) => g.notes.length > 0 || g.bookmarks.length > 0);
  }, [groups, query]);

  const handleCopy = async (text: string) => {
    if (await copyText(text)) toast.success(t("notes.copied"));
    else toast.error(t("notes.copyFailed"));
  };
  const allText = () => buildAllNotesText(groups.map((g) => ({ work: g.work, annotations: g.items })));

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("annotations").delete().eq("id", id);
    if (error) {
      toast.error(t("notes.error"));
      return;
    }
    setConfirmId(null);
    toast.success(t("notes.deleted"));
    void queryClient.invalidateQueries({ queryKey: ["my-annotations"] });
    void queryClient.invalidateQueries({ queryKey: ["annotations"] });
  };

  const totalNotes = groups.reduce((n, g) => n + g.notes.length, 0);
  const totalBookmarks = groups.reduce((n, g) => n + g.bookmarks.length, 0);

  return (
    <Layout>
      <SEO
        title="Mes notes — KMG Bibliothèque"
        description="Vos notes de lecture et vos signets, classés par ouvrage."
        path="/profil/notes"
        noindex
      />
      <div className="container py-10">
        <div className="max-w-3xl mx-auto space-y-6">
          <Link to="/profil" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />
            {t("mynotes.back")}
          </Link>

          <div>
            <h1 className="font-serif text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2">
              <StickyNote className="h-6 w-6 text-primary" />
              {t("mynotes.title")}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">{t("mynotes.subtitle")}</p>
          </div>

          {!authReady || (user && isLoading) ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : !user ? (
            <div className="rounded-xl border border-border p-6 text-center space-y-3">
              <p className="text-sm text-muted-foreground">{t("mynotes.loginRequired")}</p>
              <Button asChild><Link to="/auth">{t("nav.login")}</Link></Button>
            </div>
          ) : isError ? (
            <div className="rounded-xl border border-border p-6 text-center space-y-3">
              <p className="text-sm text-muted-foreground">{t("notes.error")}</p>
              <Button variant="outline" onClick={() => void refetch()}>{t("notes.retry")}</Button>
            </div>
          ) : groups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3">
              <StickyNote className="h-10 w-10 mx-auto text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">{t("mynotes.empty")}</p>
              <Button asChild variant="outline"><Link to="/bibliotheque">{t("nav.library")}</Link></Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("mynotes.search")}
                    className="pl-9"
                    type="search"
                  />
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => void handleCopy(allText())} className="gap-1.5">
                    <Copy className="h-4 w-4" />
                    {t("mynotes.copyAll")}
                  </Button>
                  {canDownloadTextFile() && (
                    <Button variant="outline" size="sm" onClick={() => downloadTextFile("mes-notes-kmg.txt", allText())} className="gap-1.5">
                      <Download className="h-4 w-4" />
                      {t("mynotes.downloadAll")}
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("mynotes.counts", { notes: String(totalNotes), bookmarks: String(totalBookmarks) })}
              </p>

              {filtered.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">{t("mynotes.noResults")}</p>
              ) : (
                <div className="space-y-4">
                  {filtered.map((g) => (
                    <section key={g.publicationId} className="rounded-xl border border-border bg-card overflow-hidden">
                      <div className="px-4 py-3 border-b border-border flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          {g.path ? (
                            <Link to={g.path} className="font-semibold text-foreground hover:text-primary break-words">{g.work.title}</Link>
                          ) : (
                            <span className="font-semibold text-muted-foreground">{g.work.title}</span>
                          )}
                          {g.work.author && <div className="text-xs text-muted-foreground">{g.work.author}</div>}
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-xs"
                            onClick={() => void handleCopy(buildWorkNotesText(g.work, g.items))}
                          >
                            <Copy className="h-3.5 w-3.5" />
                            {t("notes.copy")}
                          </Button>
                          {canDownloadTextFile() && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 gap-1 text-xs"
                              onClick={() => downloadTextFile(notesFileName(g.work.title), buildWorkNotesText(g.work, g.items))}
                            >
                              <Download className="h-3.5 w-3.5" />
                              .txt
                            </Button>
                          )}
                        </div>
                      </div>

                      {g.bookmarks.length > 0 && (
                        <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center gap-1.5">
                          <Bookmark className="h-3.5 w-3.5 text-muted-foreground" />
                          {g.bookmarks.map((b) =>
                            g.path ? (
                              <Link
                                key={b.id}
                                to={`${g.path}?page=${b.page_number}`}
                                className="rounded-full border border-border px-2.5 py-0.5 text-xs hover:bg-accent"
                                title={t("mynotes.open", { page: String(b.page_number) })}
                              >
                                p. {b.page_number}
                              </Link>
                            ) : (
                              <span key={b.id} className="rounded-full border border-border px-2.5 py-0.5 text-xs">p. {b.page_number}</span>
                            ),
                          )}
                        </div>
                      )}

                      <ul className="divide-y divide-border">
                        {g.notes.map((n) => (
                          <li key={n.id} className="px-4 py-3 flex items-start gap-3">
                            <span className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: n.color }} />
                            <div className="flex-1 min-w-0">
                              {g.path ? (
                                <Link to={`${g.path}?page=${n.page_number}`} className="text-xs font-medium text-primary hover:underline">
                                  {t("mynotes.open", { page: String(n.page_number) })}
                                </Link>
                              ) : (
                                <span className="text-xs text-muted-foreground">{t("notes.page", { page: String(n.page_number) })}</span>
                              )}
                              <p className="text-sm text-foreground whitespace-pre-wrap break-words mt-0.5">{n.content}</p>
                              {confirmId === n.id && (
                                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2">
                                  <span className="text-xs font-medium text-destructive">{t("notes.confirmDelete")}</span>
                                  <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => void handleDelete(n.id)}>
                                    {t("notes.confirmYes")}
                                  </Button>
                                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmId(null)}>
                                    {t("notes.cancel")}
                                  </Button>
                                </div>
                              )}
                            </div>
                            {confirmId !== n.id && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0 text-destructive shrink-0"
                                onClick={() => setConfirmId(n.id)}
                                aria-label={t("notes.delete")}
                                title={t("notes.delete")}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}
