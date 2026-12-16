import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Clock, Feather, Loader2, Plus, UserRound } from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/seo/SEO";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import {
  AUTHOR_STATUS, useAuthorProgramSettings, useMyAuthorProfile, useMyAuthorSubmissions, type AuthorSubmission,
} from "@/hooks/useAuthorSpace";
import { AuthorProfileForm } from "@/components/author/AuthorProfileForm";
import { AuthorProfileReviewReport } from "@/components/author/AuthorProfileReviewReport";
import { useLatestAuthorProfileReview } from "@/hooks/useAuthorProfileReview";
import { useQueryClient } from "@tanstack/react-query";
import { AuthorSubmissionList } from "@/components/author/AuthorSubmissionList";
import { SubmissionEditor } from "@/components/author/SubmissionEditor";
import { AuthorDashboardPanel, AuthorEarningsPanel } from "@/components/author/AuthorStats";
import { WithdrawalPanel } from "@/components/author/WithdrawalPanel";
import { cn } from "@/lib/utils";

const TABS = ["tableau", "ouvrages", "revenus", "profil"] as const;
type Tab = (typeof TABS)[number];

export default function EspaceAuteur() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: profile, isLoading: profileLoading } = useMyAuthorProfile();
  const { data: settings } = useAuthorProgramSettings();
  const { data: submissions = [], isLoading: subsLoading } = useMyAuthorSubmissions();
  const [editing, setEditing] = useState<AuthorSubmission | "new" | null>(null);

  const tab: Tab = (TABS as readonly string[]).includes(params.get("onglet") ?? "") ? (params.get("onglet") as Tab) : "tableau";
  const setTab = (t: string) => { setEditing(null); setParams(t === "tableau" ? {} : { onglet: t }, { replace: true }); };

  useEffect(() => { if (editing) window.scrollTo({ top: 0 }); }, [editing]);

  const seo = <SEO title="Espace Auteur — KMG Bibliothèque" description="Publiez vos ouvrages sur KMG Bibliothèque et suivez leur validation." path="/espace-auteur" noindex />;

  if (loading || (user && profileLoading)) {
    return <Layout>{seo}<div className="container py-20 flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div></Layout>;
  }

  if (!user) {
    return (
      <Layout>{seo}
        <div className="container py-16 max-w-md text-center space-y-4">
          <Feather className="mx-auto h-12 w-12 text-primary/60" />
          <h1 className="font-serif text-3xl font-bold">Espace Auteur</h1>
          <p className="text-muted-foreground">Connectez-vous pour publier vos ouvrages sur KMG Bibliothèque.</p>
          <Button onClick={() => navigate("/auth")}>Se connecter ou créer un compte</Button>
        </div>
      </Layout>
    );
  }

  const header = (
    <div className="text-center mb-8">
      <div className="mx-auto mb-3 h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center">
        <Feather className="h-7 w-7 text-primary" />
      </div>
      <h1 className="font-serif text-3xl md:text-4xl font-bold">Espace Auteur</h1>
      <p className="text-muted-foreground mt-2 max-w-xl mx-auto">
        Publiez vos ouvrages sur KMG Bibliothèque. Vous restez propriétaire de vos droits et êtes rémunéré selon les pages réellement lues.
      </p>
      <span className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
        <Link to="/guide-auteur" className="text-primary underline underline-offset-2">Lire le guide de l'auteur, étape par étape</Link>
        <Link to="/guide-article" className="text-primary underline underline-offset-2">Publier un article scientifique</Link>
      </span>
    </div>
  );

  // ------------------------------------------------------------ pas encore auteur
  if (!profile) {
    const open = settings?.author_program_open === "true";
    return (
      <Layout>{seo}
        <div className="container py-10 sm:py-12 max-w-3xl">
          {header}
          {open ? (
            <Card className="shadow-elegant">
              <CardHeader>
                <CardTitle className="font-serif text-2xl">Devenir auteur KMG</CardTitle>
                <CardDescription>
                  Présentez-vous. L'équipe KMG examine chaque demande ; vous serez notifié dès qu'elle est validée.
                </CardDescription>
              </CardHeader>
              <CardContent><AuthorProfileForm submitLabel="Envoyer ma demande" /></CardContent>
            </Card>
          ) : (
            <Card><CardContent className="py-10 text-center space-y-3">
              <Clock className="mx-auto h-10 w-10 text-muted-foreground/50" />
              <p className="font-medium">L'Espace Auteur ouvrira très bientôt.</p>
              <p className="text-sm text-muted-foreground">Les inscriptions des auteurs ne sont pas encore ouvertes. Revenez prochainement ou <Link to="/contact" className="underline">contactez-nous</Link>.</p>
            </CardContent></Card>
          )}
        </div>
      </Layout>
    );
  }

  const st = AUTHOR_STATUS[profile.status] ?? AUTHOR_STATUS.pending;

  // ------------------------------------------------------------ demande en cours / suspendu / refusée
  if (profile.status !== "approved") {
    return (
      <Layout>{seo}
        <div className="container py-10 sm:py-12 max-w-3xl space-y-6">
          {header}
          <Card>
            <CardContent className="py-6 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{profile.pen_name}</span>
                <Badge className={cn("border-0", st.className)}>{st.label}</Badge>
              </div>
              {profile.status === "pending" && <p className="text-sm text-muted-foreground">Votre demande a bien été reçue. L'équipe KMG vous notifiera dès qu'elle aura été examinée.</p>}
              {profile.status === "suspended" && <p className="text-sm text-muted-foreground">Votre compte auteur est suspendu. Contactez l'équipe KMG pour en savoir plus.</p>}
              {profile.admin_note && <p className="text-sm rounded bg-muted/50 p-3 whitespace-pre-line">{profile.admin_note}</p>}
            </CardContent>
          </Card>
          {profile.status === "pending" && <ProfileRobotCard profileId={profile.id} updatedAt={profile.updated_at} />}
          {(profile.status === "pending" || profile.status === "rejected") && (
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-xl">{profile.status === "rejected" ? "Compléter et renvoyer ma demande" : "Ma demande"}</CardTitle>
              </CardHeader>
              <CardContent>
                <AuthorProfileForm profile={profile} submitLabel={profile.status === "rejected" ? "Renvoyer ma demande" : "Mettre à jour ma demande"} />
              </CardContent>
            </Card>
          )}
        </div>
      </Layout>
    );
  }

  // ------------------------------------------------------------ auteur validé
  const inProgress = submissions.filter((s) => ["submitted", "under_review", "approved"].includes(s.status));
  const toFix = submissions.filter((s) => s.status === "changes_requested");

  return (
    <Layout>{seo}
      <div className="container py-8 sm:py-12 max-w-5xl">
        {header}
        {editing ? (
          <SubmissionEditor
            profile={profile}
            submission={editing === "new" ? null : editing}
            onClose={() => { setEditing(null); setTab("ouvrages"); }}
          />
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
              <TabsList className="grid w-full grid-cols-4 sm:w-auto h-auto">
                <TabsTrigger value="tableau" className="px-2">Tableau<span className="hidden sm:inline">&nbsp;de bord</span></TabsTrigger>
                <TabsTrigger value="ouvrages" className="px-2">Ouvrages</TabsTrigger>
                <TabsTrigger value="revenus" className="px-2">Revenus</TabsTrigger>
                <TabsTrigger value="profil" className="px-2">Profil</TabsTrigger>
              </TabsList>
              <Button onClick={() => setEditing("new")} className="gap-2"><Plus className="h-4 w-4" /> Soumettre un ouvrage</Button>
            </div>

            <TabsContent value="tableau" className="space-y-6">
              {toFix.length > 0 && (
                <div className="rounded-xl border border-orange-500/30 bg-orange-500/5 p-4 text-sm flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                  <span>L'équipe KMG demande des corrections sur {toFix.length} ouvrage{toFix.length > 1 ? "s" : ""}.</span>
                  <Button size="sm" variant="outline" onClick={() => setEditing(toFix[0])}>Voir les corrections</Button>
                </div>
              )}
              {inProgress.length > 0 && (
                <p className="text-sm text-muted-foreground">{inProgress.length} ouvrage{inProgress.length > 1 ? "s" : ""} en cours de vérification ou en attente de publication.</p>
              )}
              <AuthorDashboardPanel />
              <p className="text-xs text-muted-foreground">
                Chaque mois, {Math.round(Number(settings?.royalty_author_share ?? "0.4") * 100)} % des revenus nets des abonnements sont répartis
                entre les auteurs, au prorata des pages admissibles lues. Une page compte lorsqu'elle reste affichée au moins
                {" "}{settings?.reading_min_visible_seconds ?? "20"} secondes pendant une lecture active, une seule fois par lecteur et par mois.
              </p>
            </TabsContent>

            <TabsContent value="revenus">
              <AuthorEarningsPanel withdrawals={<WithdrawalPanel profile={profile} />} />
            </TabsContent>

            <TabsContent value="ouvrages">
              {subsLoading ? (
                <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
              ) : (
                <AuthorSubmissionList submissions={submissions} onEdit={setEditing} onNew={() => setEditing("new")} />
              )}
            </TabsContent>

            <TabsContent value="profil">
              <Card>
                <CardHeader>
                  <CardTitle className="font-serif text-xl flex items-center gap-2"><UserRound className="h-5 w-5" /> Mon profil d'auteur</CardTitle>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">Statut : <Badge className={cn("border-0", st.className)}>{st.label}</Badge></div>
                </CardHeader>
                <CardContent><AuthorProfileForm profile={profile} submitLabel="Enregistrer" /></CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </Layout>
  );
}

/** Rapport du robot sur la demande en attente ; se met à jour seul après chaque modification du profil. */
function ProfileRobotCard({ profileId, updatedAt }: { profileId: string; updatedAt: string }) {
  const qc = useQueryClient();
  const { data: review, isLoading } = useLatestAuthorProfileReview(profileId, updatedAt);
  const recentChange = Date.now() - new Date(updatedAt).getTime() < 120_000;
  const waiting = recentChange && (!review || new Date(review.created_at).getTime() < new Date(updatedAt).getTime() - 2000);
  useEffect(() => {
    if (review?.auto_approved) qc.invalidateQueries({ queryKey: ["my-author-profile"] });
  }, [review?.auto_approved, qc]);
  if (isLoading || (!review && !waiting)) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-xl">Vérification automatique</CardTitle>
        <CardDescription>Le robot de KMG contrôle votre profil à chaque envoi, pour faciliter sa validation.</CardDescription>
      </CardHeader>
      <CardContent><AuthorProfileReviewReport review={review} view="author" waiting={waiting} /></CardContent>
    </Card>
  );
}
