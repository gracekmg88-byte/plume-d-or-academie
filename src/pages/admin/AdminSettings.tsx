import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import { Feather, LogOut, ArrowLeft, Settings, CreditCard, ImageDown, Loader2, Download, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useBillingConfig } from "@/hooks/useBillingConfig";
import { useDownloadSetting } from "@/hooks/useDownloadSetting";
import { useAuditLog } from "@/hooks/useAuditLog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { PaymentSettingsForm } from "@/components/admin/PaymentSettingsForm";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { compressImage } from "@/lib/compress-image";
import { AdminCredentialsCard } from "@/components/admin/AdminCredentialsCard";
import { compressedCoverPath, coverDecision, worthReplacing, type CoverEntry } from "@/lib/cover-compression";
import { useQueryClient } from "@tanstack/react-query";

export default function AdminSettings() {
  const { user, isAdmin, loading, signOut } = useAuth();
  const { hidePremiumUI } = useBillingConfig();
  const { allowDownloads, isLoading: downloadSettingLoading, toggleDownload } = useDownloadSetting();
  const { logs, isLoading: logsLoading } = useAuditLog();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [isCompressing, setIsCompressing] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate("/admin");
  };

  const [compressionProgress, setCompressionProgress] = useState("");

  const handleCompressCovers = async () => {
    setIsCompressing(true);
    setCompressionProgress("Récupération de la liste...");
    try {
      // Liste des couvertures avec leur taille : seules les grosses sont téléchargées.
      const { data, error } = await supabase.functions.invoke("compress-covers");
      if (error) throw error;
      const covers = ((data as { covers?: CoverEntry[] })?.covers ?? []);

      if (!covers.length) {
        toast.info("Aucune couverture à compresser");
        return;
      }

      const todo = covers.filter((c) => coverDecision(c) === "process");
      let compressed = 0;
      let totalSaved = 0;
      const failures: string[] = [];

      for (let i = 0; i < todo.length; i++) {
        const cover = todo[i];
        const label = cover.title ? cover.title.slice(0, 40) : cover.id.slice(0, 8);
        setCompressionProgress(`${i + 1}/${todo.length} — ${label}…`);

        try {
          // Téléchargement de l'original (3 min maximum : connexion lente acceptée, mais une image
          // bloquée ne fige pas tout).
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 180_000);
          let blob: Blob;
          try {
            const response = await fetch(cover.url, { signal: ctrl.signal, cache: "no-store" });
            if (!response.ok) throw new Error(`téléchargement ${response.status}`);
            blob = await response.blob();
          } catch (e) {
            if (ctrl.signal.aborted) throw new Error("téléchargement trop long (connexion lente), réessayez");
            throw e;
          } finally {
            clearTimeout(timer);
          }
          const oldSize = blob.size;

          const file = new File([blob], "cover.jpg", { type: blob.type });
          const compressedFile = await compressImage(file, { maxWidth: 800, maxHeight: 1200, quality: 0.75 });
          const newSize = compressedFile.size;
          if (!worthReplacing(oldSize, newSize)) continue;

          // Nouveau nom à chaque fois : les téléphones n'affichent pas l'ancienne image gardée en cache.
          const ext = compressedFile.name.split(".").pop() || "webp";
          const fileName = compressedCoverPath(cover.id, ext);
          const { error: uploadError } = await supabase.storage
            .from("publications")
            .upload(fileName, compressedFile, { upsert: false, contentType: compressedFile.type, cacheControl: "31536000" });
          if (uploadError) throw new Error(`envoi : ${uploadError.message}`);

          const { data: urlData } = supabase.storage.from("publications").getPublicUrl(fileName);
          const { data: updated, error: updateError } = await supabase
            .from("publications")
            .update({ cover_image_url: urlData.publicUrl })
            .eq("id", cover.id)
            .select("id");
          if (updateError || !updated?.length) {
            await supabase.storage.from("publications").remove([fileName]);
            throw new Error(`enregistrement : ${updateError?.message ?? "refusé"}`);
          }

          totalSaved += oldSize - newSize;
          compressed++;
        } catch (err) {
          failures.push(`${label} (${err instanceof Error ? err.message : "erreur"})`);
        }
      }

      if (compressed > 0) {
        queryClient.invalidateQueries({ queryKey: ["publications"] });
        queryClient.invalidateQueries({ queryKey: ["admin-publications"] });
        queryClient.invalidateQueries({ queryKey: ["featured-publications"] });
        toast.success(`${compressed} couverture(s) compressée(s), ${Math.round(totalSaved / 1024)} Ko économisés`);
      } else if (!failures.length) {
        toast.info(`Toutes les couvertures sont déjà optimisées (${covers.length} vérifiées)`);
      }
      if (failures.length) {
        toast.error(`${failures.length} couverture(s) non traitée(s) : ${failures.slice(0, 3).join(" ; ")}${failures.length > 3 ? "…" : ""}`, { duration: 12000 });
      }
    } catch (error: any) {
      toast.error(error.message || "Erreur lors de la compression");
    } finally {
      setIsCompressing(false);
      setCompressionProgress("");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Chargement...</div>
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
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-secondary border-b border-border">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
              <Feather className="h-5 w-5" />
            </div>
            <div>
              <span className="font-serif font-bold text-secondary-foreground">Administration</span>
              <span className="text-secondary-foreground/60 text-sm ml-2">Paramètres</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Link to="/" className="text-secondary-foreground/70 hover:text-secondary-foreground text-sm">
              Voir le site
            </Link>
            <Button variant="ghost" size="sm" onClick={handleSignOut} className="text-secondary-foreground gap-2">
              <LogOut className="h-4 w-4" />
              Déconnexion
            </Button>
          </div>
        </div>
      </header>

      <div className="container py-8">
        {/* Back to Dashboard */}
        <Link
          to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE}
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour au tableau de bord
        </Link>

        {/* Title */}
        <h1 className="font-serif text-2xl font-bold text-foreground mb-8">
          Paramètres
        </h1>

        {/* Only show payment tab when billing is enabled */}
        {hidePremiumUI ? (
          // Simple account settings only when billing is disabled
          <div className="max-w-2xl space-y-6">
            {/* Account Info */}
            <div className="bg-card rounded-xl border border-border p-6">
              <div className="flex items-center gap-4 mb-4">
                <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Settings className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <h2 className="font-semibold text-foreground">Informations du compte</h2>
                  <p className="text-muted-foreground text-sm">{user.email}</p>
                </div>
              </div>
            </div>

            <AdminCredentialsCard />

            {/* Download Toggle */}
            <div className="bg-card rounded-xl border border-border p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Download className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-foreground">Téléchargements : arrêt d'urgence</h2>
                    <p className="text-sm text-muted-foreground">
                      {allowDownloads ? "Actifs : seuls les documents autorisés dans la section « Téléchargements » sont téléchargeables" : "Tous les téléchargements sont bloqués"}
                    </p>
                  </div>
                </div>
                <Switch
                  checked={allowDownloads}
                  onCheckedChange={(checked) => {
                    toggleDownload.mutate(checked, {
                      onSuccess: () => toast.success(checked ? "Téléchargement activé" : "Téléchargement désactivé"),
                      onError: () => toast.error("Erreur lors de la mise à jour"),
                    });
                  }}
                  disabled={toggleDownload.isPending || downloadSettingLoading}
                />
              </div>
            </div>

            {/* Compress Covers */}
            <div className="bg-card rounded-xl border border-border p-6">
              <div className="flex items-center gap-3 mb-4">
                <ImageDown className="h-5 w-5 text-primary" />
                <h2 className="font-semibold text-foreground">Optimisation des images</h2>
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                Compresse toutes les images de couverture existantes pour réduire leur taille et accélérer le chargement.
              </p>
              <Button
                onClick={handleCompressCovers}
                disabled={isCompressing}
                variant="outline"
                className="w-full gap-2"
              >
                {isCompressing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {compressionProgress || "Compression en cours..."}
                  </>
                ) : (
                  <>
                    <ImageDown className="h-4 w-4" />
                    Compresser les couvertures existantes
                  </>
                )}
              </Button>
            </div>

            {/* Audit Log */}
            <div className="bg-card rounded-xl border border-border p-6">
              <div className="flex items-center gap-3 mb-4">
                <ClipboardList className="h-5 w-5 text-primary" />
                <h2 className="font-semibold text-foreground">Historique des modifications</h2>
              </div>
              {logsLoading ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Chargement...
                </div>
              ) : logs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune modification enregistrée.</p>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {logs.map((log) => (
                    <div key={log.id} className="flex flex-col gap-1 border-b border-border pb-3 last:border-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-foreground">{log.action}</span>
                        <span className="text-xs text-muted-foreground shrink-0">
                          {format(new Date(log.created_at), "d MMM yyyy HH:mm", { locale: fr })}
                        </span>
                      </div>
                      <div className="flex gap-2 text-xs text-muted-foreground">
                        <span>Table : {log.table_name}</span>
                        {log.old_value && <span>• Ancien : {log.old_value}</span>}
                        {log.new_value && <span>• Nouveau : {log.new_value}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          // Full settings with payment tab when billing is enabled
          <Tabs defaultValue="account" className="max-w-2xl">
            <TabsList className="mb-6">
              <TabsTrigger value="account" className="gap-2">
                <Settings className="h-4 w-4" />
                Compte
              </TabsTrigger>
              <TabsTrigger value="payment" className="gap-2">
                <CreditCard className="h-4 w-4" />
                Paiement
              </TabsTrigger>
            </TabsList>

            <TabsContent value="account" className="space-y-6">
              {/* Account Info */}
              <div className="bg-card rounded-xl border border-border p-6">
                <div className="flex items-center gap-4 mb-4">
                  <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
                    <Settings className="h-6 w-6 text-primary" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-foreground">Informations du compte</h2>
                    <p className="text-muted-foreground text-sm">{user.email}</p>
                  </div>
                </div>
              </div>

              <AdminCredentialsCard />

              {/* Download Toggle */}
              <div className="bg-card rounded-xl border border-border p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Download className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-foreground">Téléchargements : arrêt d'urgence</h2>
                      <p className="text-sm text-muted-foreground">
                        {allowDownloads ? "Actifs : seuls les documents autorisés dans la section « Téléchargements » sont téléchargeables" : "Tous les téléchargements sont bloqués"}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={allowDownloads}
                    onCheckedChange={(checked) => {
                      toggleDownload.mutate(checked, {
                        onSuccess: () => toast.success(checked ? "Téléchargement activé" : "Téléchargement désactivé"),
                        onError: () => toast.error("Erreur lors de la mise à jour"),
                      });
                    }}
                    disabled={toggleDownload.isPending || downloadSettingLoading}
                  />
                </div>
              </div>

              {/* Compress Covers */}
              <div className="bg-card rounded-xl border border-border p-6">
                <div className="flex items-center gap-3 mb-4">
                  <ImageDown className="h-5 w-5 text-primary" />
                  <h2 className="font-semibold text-foreground">Optimisation des images</h2>
                </div>
                <p className="text-sm text-muted-foreground mb-4">
                  Compresse toutes les images de couverture existantes pour réduire leur taille et accélérer le chargement.
                </p>
                <Button
                  onClick={handleCompressCovers}
                  disabled={isCompressing}
                  variant="outline"
                  className="w-full gap-2"
                >
                  {isCompressing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {compressionProgress || "Compression en cours..."}
                    </>
                  ) : (
                    <>
                      <ImageDown className="h-4 w-4" />
                      Compresser les couvertures existantes
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="payment">
              <PaymentSettingsForm />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
