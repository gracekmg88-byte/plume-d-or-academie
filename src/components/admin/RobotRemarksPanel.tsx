import { useState } from "react";
import { Loader2, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { authorErrorMessage, useAdminReviewSubmission, type AdminSubmissionRow } from "@/hooks/useAuthorSpace";
import type { SubmissionReview } from "@/hooks/useSubmissionReview";
import { robotRemarksMessage, whatsappLink } from "@/lib/author-messages";

/** Les remarques du robot, sous forme de message à relire puis à envoyer à l'auteur. */
export function RobotRemarksPanel({ sub, review, phone }: {
  sub: AdminSubmissionRow; review: SubmissionReview; phone: string | null | undefined;
}) {
  const send = useAdminReviewSubmission();
  const [message, setMessage] = useState(() => robotRemarksMessage({
    title: sub.title, reference: sub.reference, checks: review.checks,
  }));
  const [hasRemarks] = useState(() => message !== "");

  if (sub.status === "changes_requested" && sub.admin_note) {
    const wa = whatsappLink(phone, `Bonjour ${sub.author_profiles?.pen_name ?? sub.author_name},\n\n${sub.admin_note}`);
    return (
      <div className="mt-4 border-t pt-3 space-y-2 text-sm">
        <p>Les corrections ont été envoyées à l'auteur par e-mail. Il peut maintenant modifier son ouvrage et le renvoyer.</p>
        {wa && (
          <Button variant="outline" asChild className="gap-1.5">
            <a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" />Envoyer aussi par WhatsApp</a>
          </Button>
        )}
      </div>
    );
  }
  if (!hasRemarks || !["submitted", "under_review", "approved"].includes(sub.status)) return null;

  const outdated = review.pdf_path !== null && review.pdf_path !== sub.pdf_path;
  const submit = async () => {
    try {
      await send.mutateAsync({ id: sub.id, status: "changes_requested", note: message });
      toast.success("Remarques envoyées à l'auteur");
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };

  return (
    <div className="mt-4 border-t pt-3 space-y-2">
      <Label htmlFor="robot-message">Message pour l'auteur</Label>
      <Textarea id="robot-message" value={message} onChange={(e) => setMessage(e.target.value)} rows={12} maxLength={10000} />
      <p className="text-xs text-muted-foreground">
        Relisez et modifiez si besoin. L'auteur reçoit ce message par e-mail, et l'ouvrage passe à « Corrections demandées » pour qu'il puisse le corriger.
      </p>
      {outdated && <p className="text-sm text-amber-700 dark:text-amber-400">Ce rapport porte sur un ancien fichier : relancez la vérification avant d'envoyer.</p>}
      <Button onClick={submit} disabled={send.isPending || outdated || !message.trim()} className="gap-1.5">
        {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}Envoyer à l'auteur
      </Button>
    </div>
  );
}
