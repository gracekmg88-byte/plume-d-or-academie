import { useState, useEffect } from "react";
import { preloadAdminRoutes } from "@/lib/route-preload";
import { saveScrollPosition } from "@/lib/scroll-restoration";
import { ADMIN_DASHBOARD_SCROLL_KEY } from "@/lib/admin-nav";
import { useNavigate, Link } from "react-router-dom";
import { FileSignature, 
  Feather, LogOut, Plus, Book, FileText, GraduationCap, Newspaper, 
  Eye, LayoutDashboard, Settings, Trash2, Edit, ToggleLeft, ToggleRight,
  MessageSquare, Mail, Copy, Download, Users, Smartphone, Send, Loader2,
  ShieldCheck, Crown, Lock, Unlock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useBillingConfig } from "@/hooks/useBillingConfig";
import { ReadingStats } from "@/components/admin/ReadingStats";
import { GlobalStatsCard } from "@/components/admin/GlobalStatsCard";
import { SignupStatsCard } from "@/components/admin/SignupStatsCard";
import { CertificationsCard } from "@/components/admin/CertificationsCard";
import { FeaturedCarouselPreview } from "@/components/admin/FeaturedCarouselPreview";
import { LibraryLayoutSettings } from "@/components/admin/LibraryLayoutSettings";
import { HomepageLayoutSettings } from "@/components/admin/HomepageLayoutSettings";
import { AdjustViewsButton } from "@/components/admin/AdjustViewsButton";
import { ModerationCard } from "@/components/admin/ModerationCard";
import { ShareDownloadLinkButton } from "@/components/admin/ShareDownloadLinkButton";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { useAdminPublications, useDeletePublication, useUpdatePublication } from "@/hooks/usePublications";
import { useSetPublicationAccess } from "@/hooks/usePremium";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

type Category = "livre" | "memoire" | "tfc" | "article";

const categoryConfig: Record<Category, { label: string; icon: typeof Book; className: string }> = {
  livre: { label: "Livre", icon: Book, className: "bg-primary/10 text-primary" },
  memoire: { label: "Mémoire", icon: GraduationCap, className: "bg-blue-500/10 text-blue-600" },
  tfc: { label: "TFC", icon: FileText, className: "bg-green-500/10 text-green-600" },
  article: { label: "Article", icon: Newspaper, className: "bg-purple-500/10 text-purple-600" },
};

export default function AdminDashboard() {
  const { user, isAdmin, loading, signOut } = useAuth();
  const { data: publications, isLoading } = useAdminPublications();
  const deletePublication = useDeletePublication();
  const updatePublication = useUpdatePublication();
  const { hidePremiumUI } = useBillingConfig();
  const navigate = useNavigate();

  const [sendingNewsletter, setSendingNewsletter] = useState(false);
  // Réserver aux abonnés / rendre gratuit (toutes catégories) : confirmation obligatoire,
  // qui rappelle le type de document pour éviter de réserver un mémoire ou un article par erreur.
  const setAccess = useSetPublicationAccess();
  const [accessTarget, setAccessTarget] = useState<{ id: string; title: string; category: Category; premium: boolean } | null>(null);
  const [accessBusyId, setAccessBusyId] = useState<string | null>(null);

  const handleConfirmAccess = async () => {
    if (!accessTarget) return;
    const { id, premium } = accessTarget;
    setAccessTarget(null);
    setAccessBusyId(id);
    try {
      await setAccess.mutateAsync({ publicationId: id, accessLevel: premium ? "free" : "premium" });
      toast.success(premium ? "Redevenu gratuit : PDF de nouveau public" : "Réservé aux abonnés : PDF déplacé dans le stockage privé");
    } catch (err) {
      toast.error("Changement impossible : " + (err instanceof Error ? err.message : "erreur inconnue"));
    } finally {
      setAccessBusyId(null);
    }
  };

  // Warm up all admin route bundles so navigation is instant
  useEffect(() => {
    preloadAdminRoutes();
  }, []);

  const handleSignOut = async () => {
    await signOut();
    navigate("/admin");
  };

  const handleSendNewsletter = async () => {
    setSendingNewsletter(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-newsletter");
      if (error) throw error;
      if (data?.emailsSent > 0) {
        toast.success(`Newsletter envoyée à ${data.emailsSent} abonné(s) avec ${data.publications} publication(s)`);
      } else if (data?.message) {
        toast.info(data.message);
      } else {
        toast.info("Aucun email envoyé");
      }
    } catch (err: any) {
      toast.error("Erreur lors de l'envoi : " + (err.message || "Erreur inconnue"));
    } finally {
      setSendingNewsletter(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deletePublication.mutateAsync(id);
      toast.success("Publication supprimée");
    } catch {
      toast.error("Erreur lors de la suppression");
    }
  };

  const handleTogglePublish = async (id: string, currentStatus: boolean) => {
    try {
      await updatePublication.mutateAsync({ id, is_published: !currentStatus });
      toast.success(currentStatus ? "Publication retirée" : "Publication publiée");
    } catch {
      toast.error("Erreur lors de la mise à jour");
    }
  };

  const handleToggleDownload = async (id: string, currentStatus: boolean) => {
    try {
      await updatePublication.mutateAsync({ id, allow_download: !currentStatus } as any);
      toast.success(!currentStatus ? "Téléchargement activé" : "Téléchargement désactivé");
    } catch {
      toast.error("Erreur lors de la mise à jour");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="text-center">
          <h1 className="font-serif text-2xl font-bold text-foreground mb-4">
            Accès non autorisé
          </h1>
          <p className="text-muted-foreground mb-6">
            Vous devez être administrateur pour accéder à cette page.
          </p>
          <Link to="/admin">
            <Button>Se connecter</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    // Position mémorisée au clic sur une option : les boutons « Retour » y ramènent.
    <div className="min-h-screen bg-background" onClickCapture={() => saveScrollPosition(ADMIN_DASHBOARD_SCROLL_KEY)}>
      {/* Header */}
      <header className="sticky top-0 z-50 bg-secondary border-b border-border">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
              <Feather className="h-5 w-5" />
            </div>
            <div>
              <span className="font-serif font-bold text-secondary-foreground">Administration</span>
              <span className="hidden sm:inline text-secondary-foreground/60 text-sm ml-2">KMG Bibliothèque</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <Link to="/" className="text-secondary-foreground/70 hover:text-secondary-foreground text-sm whitespace-nowrap">
              Voir le site
            </Link>
            <Button variant="ghost" size="sm" onClick={handleSignOut} aria-label="Déconnexion" className="text-secondary-foreground gap-2">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Déconnexion</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="container py-8">
        {/* Global Stats */}
        <div className="mb-8">
          <GlobalStatsCard />
        </div>
        <div className="mb-8">
          <SignupStatsCard />
        </div>

        {/* Quick Links */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-8">
          <Link to="/admin/submissions" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-amber-500/10 flex items-center justify-center">
                  <GraduationCap className="h-6 w-6 text-amber-600" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Soumissions</div>
                  <div className="text-sm text-muted-foreground">Mémoires étudiants</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/messages" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <MessageSquare className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Messages</div>
                  <div className="text-sm text-muted-foreground">Voir les demandes</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/users" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-secondary flex items-center justify-center">
                  <Users className="h-6 w-6 text-secondary-foreground" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Utilisateurs</div>
                  <div className="text-sm text-muted-foreground">
                    {hidePremiumUI ? "Consulter les inscrits" : "Gérer les abonnements"}
                  </div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/visiteurs" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Eye className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Visiteurs</div>
                  <div className="text-sm text-muted-foreground">Qui visite la bibliothèque</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/partenariats" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <FileSignature className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Partenariats</div>
                  <div className="text-sm text-muted-foreground">Contrats avec les universités</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/devices" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-green-500/10 flex items-center justify-center">
                  <Smartphone className="h-6 w-6 text-green-600" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Appareils</div>
                  <div className="text-sm text-muted-foreground">Notifications push</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/premium" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-amber-500/10 flex items-center justify-center">
                  <Crown className="h-6 w-6 text-amber-600" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Premium</div>
                  <div className="text-sm text-muted-foreground">Abonnés, formules & paiements</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/telechargements" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-sky-500/10 flex items-center justify-center">
                  <Download className="h-6 w-6 text-sky-600" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Téléchargements</div>
                  <div className="text-sm text-muted-foreground">Autoriser ou bloquer par document</div>
                </div>
              </div>
            </div>
          </Link>
          <ModerationCard />
          <Link to="/admin/espace-auteurs" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Feather className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Programme auteurs</div>
                  <div className="text-sm text-muted-foreground">Ouvrages soumis, auteurs, contrat</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/authors" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-violet-500/10 flex items-center justify-center">
                  <Users className="h-6 w-6 text-violet-600" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Auteurs</div>
                  <div className="text-sm text-muted-foreground">Biographies & photos</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/seo" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-amber-500/10 flex items-center justify-center">
                  <Eye className="h-6 w-6 text-amber-600" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">SEO Google</div>
                  <div className="text-sm text-muted-foreground">Sitemap & indexation</div>
                </div>
              </div>
            </div>
          </Link>
          <Link to="/admin/auth-logs" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <ShieldCheck className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Journal d'auth</div>
                  <div className="text-sm text-muted-foreground">Sessions & accès admin</div>
                </div>
              </div>
            </div>
          </Link>
          <div
            onClick={handleSendNewsletter}
            className={cn(
              "block cursor-pointer",
              sendingNewsletter && "pointer-events-none opacity-60"
            )}
          >
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-blue-500/10 flex items-center justify-center">
                  {sendingNewsletter ? (
                    <Loader2 className="h-6 w-6 text-blue-600 animate-spin" />
                  ) : (
                    <Send className="h-6 w-6 text-blue-600" />
                  )}
                </div>
                <div>
                  <div className="font-semibold text-foreground">Newsletter</div>
                  <div className="text-sm text-muted-foreground">
                    {sendingNewsletter ? "Envoi en cours..." : "Envoyer maintenant"}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <Link to="/admin/settings" className="block">
            <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-lg bg-muted flex items-center justify-center">
                  <Settings className="h-6 w-6 text-muted-foreground" />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Paramètres</div>
                  <div className="text-sm text-muted-foreground">Changer le mot de passe</div>
                </div>
              </div>
            </div>
          </Link>
        </div>

        {/* Reading Statistics + Certifications */}
        <div className="space-y-6 mb-8">
          <ReadingStats title="Statistiques de lecture" />
          <CertificationsCard />
        </div>

        {/* Featured carousel preview */}
        <FeaturedCarouselPreview />

        {/* Homepage layout selector */}
        <HomepageLayoutSettings />

        {/* Library layout selector */}
        <LibraryLayoutSettings />

        {/* Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <h1 className="font-serif text-2xl font-bold text-foreground">
            Gestion des publications
          </h1>
          <Link to="/admin/publication/nouvelle">
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              Nouvelle publication
            </Button>
          </Link>
        </div>

        {/* Publications Table */}
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          {isLoading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement...</div>
          ) : publications && publications.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Titre</TableHead>
                  <TableHead>Catégorie</TableHead>
                  <TableHead>Auteur</TableHead>
                  <TableHead className="text-center">Accès</TableHead>
                  <TableHead className="text-center">Vues</TableHead>
                  <TableHead className="text-center">Statut</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {publications.map((pub) => {
                  const config = categoryConfig[pub.category as Category];
                  const Icon = config.icon;
                  return (
                    <TableRow key={pub.id}>
                      <TableCell className="font-medium max-w-[200px] truncate">
                        <div className="flex items-center gap-2">
                          {pub.title}
                          {(pub as any).allow_download === false && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger>
                                  <Download className="h-3.5 w-3.5 text-destructive line-through" />
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Téléchargement désactivé</p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge className={cn("gap-1", config.className)}>
                          <Icon className="h-3 w-3" />
                          {config.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{pub.author}</TableCell>
                      <TableCell className="text-center">
                        {(() => {
                          const premium = pub.access_level === "premium";
                          const hasPdf = !!pub.file_url || !!pub.premium_file_path;
                          if (!hasPdf) return <span className="text-xs text-muted-foreground">Aucun PDF</span>;
                          return (
                            <Button
                              variant={premium ? "outline" : "ghost"}
                              size="sm"
                              disabled={!!accessBusyId}
                              onClick={() => setAccessTarget({ id: pub.id, title: pub.title, category: pub.category as Category, premium })}
                              className={cn("gap-1 whitespace-nowrap", premium ? "border-amber-500/60 text-amber-700 dark:text-amber-400" : "text-muted-foreground")}
                              title={premium ? "Rendre gratuit" : "Réserver aux abonnés"}
                            >
                              {accessBusyId === pub.id ? <Loader2 className="h-4 w-4 animate-spin" /> : premium ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                              {premium ? "Abonnés" : "Gratuit"}
                            </Button>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="text-center">{pub.views_count}</TableCell>
                      <TableCell className="text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleTogglePublish(pub.id, pub.is_published)}
                          className={cn(
                            "gap-1",
                            pub.is_published ? "text-green-600" : "text-muted-foreground"
                          )}
                        >
                          {pub.is_published ? (
                            <>
                              <ToggleRight className="h-4 w-4" />
                              Publié
                            </>
                          ) : (
                            <>
                              <ToggleLeft className="h-4 w-4" />
                              Brouillon
                            </>
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {format(new Date(pub.created_at), "dd/MM/yyyy", { locale: fr })}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <AdjustViewsButton publicationId={pub.id} currentViews={pub.views_count ?? 0} />
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleToggleDownload(pub.id, (pub as any).allow_download !== false)}
                                  className={(pub as any).allow_download === false ? "text-destructive" : "text-muted-foreground"}
                                >
                                  <Download className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{(pub as any).allow_download === false ? "Activer le téléchargement" : "Désactiver le téléchargement"}</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                          {/* Lien à usage unique (expire après le premier téléchargement) */}
                          <ShareDownloadLinkButton publicationId={pub.id} title={pub.title} />
                          <Link to={`/admin/publication/${pub.id}`}>
                            <Button variant="ghost" size="icon">
                              <Edit className="h-4 w-4" />
                            </Button>
                          </Link>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="text-destructive">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Supprimer cette publication ?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Cette action est irréversible. La publication sera définitivement supprimée.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Annuler</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDelete(pub.id)}
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                >
                                  Supprimer
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              <Book className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p>Aucune publication pour le moment.</p>
              <Link to="/admin/publication/nouvelle" className="mt-4 inline-block">
                <Button size="sm" className="gap-2">
                  <Plus className="h-4 w-4" />
                  Créer une publication
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={!!accessTarget} onOpenChange={(open) => !open && setAccessTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {accessTarget?.premium ? "Rendre ce document gratuit ?" : "Réserver ce document aux abonnés ?"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {accessTarget && (
                  <div>
                    <Badge className={cn("mr-1.5 align-middle", categoryConfig[accessTarget.category]?.className)}>
                      {categoryConfig[accessTarget.category]?.label}
                    </Badge>
                    <strong className="text-foreground">{accessTarget.title}</strong>
                  </div>
                )}
                <p>
                  {accessTarget?.premium
                    ? "Le PDF redeviendra public : tout le monde pourra le lire."
                    : "Le PDF sera déplacé dans le stockage privé : seuls les abonnés Premium pourront le lire (quand le contrôle Premium est activé). Vous pourrez le rendre gratuit à tout moment."}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmAccess}>
              {accessTarget?.premium ? "Rendre gratuit" : "Réserver aux abonnés"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
