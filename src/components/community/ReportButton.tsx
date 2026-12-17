// Bouton « Signaler » d'un message du chat ou d'un commentaire : le lecteur peut préciser un
// motif ; le serveur garde une copie du contenu et prévient les administrateurs.
import { useState } from "react";
import { Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface ReportButtonProps {
  kind: "chat" | "comment";
  targetId: string;
  className?: string;
}

export function ReportButton({ kind, targetId, className }: ReportButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("content_reports").insert({
      kind,
      target_id: targetId,
      reporter_id: user?.id ?? "",
      reason: reason.trim() || null,
    });
    setSending(false);
    if (error) {
      if (error.code === "23505") toast.info("Vous avez déjà signalé ce contenu. Merci !");
      else toast.error(error.message.includes("propre message") ? error.message : "Le signalement n'a pas pu être envoyé.");
      if (error.code !== "23505") return;
    } else {
      toast.success("Merci : l'équipe KMG va examiner ce contenu.");
    }
    setOpen(false);
    setReason("");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("text-muted-foreground/70 hover:text-amber-600 transition-colors", className)}
        title="Signaler"
        aria-label="Signaler ce contenu"
      >
        <Flag className="h-3.5 w-3.5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Signaler {kind === "chat" ? "ce message" : "ce commentaire"}</DialogTitle>
            <DialogDescription>
              Insulte, spam, contenu choquant ou hors sujet ? L'équipe KMG sera prévenue. Votre nom
              n'est pas communiqué à l'auteur.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder="Motif (facultatif)"
            className="min-h-[80px] resize-none"
          />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={sending}>Annuler</Button>
            <Button onClick={send} disabled={sending} className="gap-2">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />}
              Signaler
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Message d'erreur à montrer quand le serveur refuse un message (anti-spam, longueur). */
export function communityErrorMessage(error: { message?: string } | null | undefined, fallback: string): string {
  const m = error?.message ?? "";
  if (m.includes("trop vite")) return "Vous écrivez trop vite : patientez quelques secondes.";
  if (m.includes("content_length")) return "Message vide ou trop long.";
  return fallback;
}
