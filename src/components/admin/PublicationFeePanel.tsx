import { useState } from "react";
import { Banknote, CheckCircle2, Loader2, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  authorErrorMessage, FEE_METHODS, useAdminAuthorSettings, useAdminRequestFee, useAdminSettleFee,
  type AdminSubmissionRow, type PublicationFee,
} from "@/hooks/useAuthorSpace";
import { usePaymentSettings } from "@/hooks/usePaymentSettings";
import { feeText, messageHasAmount, parseFee, paymentMessage, suggestedFee, whatsappLink } from "@/lib/author-messages";

const day = (d: string) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

type Form = "request" | "paid" | "waived" | null;

/** Frais de publication : demander le paiement à l'auteur, puis confirmer qu'il est reçu. */
export function PublicationFeePanel({ sub, fee, phone, realPages, onSettled }: {
  sub: AdminSubmissionRow;
  /** undefined = chargement en cours ou impossible. */
  fee: PublicationFee | null | undefined;
  phone: string | null | undefined;
  /** Nombre de pages réel compté par le robot. */
  realPages: number | null | undefined;
  onSettled: () => void;
}) {
  const { settings: pay, isLoading: payLoading } = usePaymentSettings();
  const { data: settings = [] } = useAdminAuthorSettings();
  const request = useAdminRequestFee();
  const settle = useAdminSettleFee();
  const [form, setForm] = useState<Form>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const [method, setMethod] = useState("mobile_money");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");

  const open = ["submitted", "under_review", "approved"].includes(sub.status);
  if (fee === undefined || (!fee && (!open || sub.published_at))) return null;

  const pages = realPages ?? sub.page_count;
  const num = (key: string) => Number(settings.find((s) => s.key === key)?.value ?? 0);
  const perPage = num("publication_fee_per_page");
  const proposal = fee ? Number(fee.amount) : suggestedFee(pages, perPage, num("publication_fee_min"));
  const amountText = typed ?? (proposal ? feeText(proposal) : "");
  const amount = parseFee(amountText);
  const message = edited ?? (amount
    ? paymentMessage({ name: sub.author_profiles?.pen_name ?? sub.author_name, title: sub.title, reference: sub.reference, pages, amount, pay })
    : "");
  const mismatch = !!amount && edited !== null && !messageHasAmount(edited, amount);
  const sentWhatsapp = fee?.status === "requested" && fee.message ? whatsappLink(phone, fee.message) : null;

  const sendRequest = async () => {
    if (!amount) return;
    try {
      await request.mutateAsync({ submissionId: sub.id, amount, message });
      toast.success("Demande de paiement envoyée à l'auteur");
      setForm(null); setTyped(null); setEdited(null);
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };
  const runSettle = async (status: "paid" | "waived") => {
    try {
      await settle.mutateAsync(status === "paid"
        ? { submissionId: sub.id, status, method, reference }
        : { submissionId: sub.id, status, note: reason });
      toast.success(status === "paid" ? "Paiement enregistré" : "Frais offerts");
      setForm(null);
      onSettled();
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };

  return (
    <section className="rounded-lg border p-3 space-y-3 text-sm">
      <h4 className="font-semibold flex items-center gap-1.5"><Banknote className="h-4 w-4 text-primary" />Frais de publication</h4>

      {fee?.status === "paid" && (
        <p className="flex gap-2"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>Payé : {feeText(Number(fee.amount))} USD, {FEE_METHODS[fee.payment_method ?? ""] ?? fee.payment_method}
            {fee.payment_reference && `, référence ${fee.payment_reference}`}{fee.settled_at && `, confirmé le ${day(fee.settled_at)}`}.</span></p>
      )}
      {fee?.status === "waived" && <p>Frais offerts. Motif : {fee.note}</p>}
      {fee?.status === "requested" && (
        <div>
          <p>En attente du paiement : <strong>{feeText(Number(fee.amount))} USD</strong>, demandé le {day(fee.requested_at!)}.</p>
          <p className="text-muted-foreground">
            {fee.email_sent_at ? `E-mail envoyé à l'auteur le ${day(fee.email_sent_at)}.`
              : Date.now() - new Date(fee.requested_at!).getTime() < 60_000 ? "Envoi de l'e-mail en cours…"
              : "L'envoi de l'e-mail n'est pas confirmé : renvoyez la demande ou utilisez WhatsApp."}
          </p>
        </div>
      )}
      {!fee && <p className="text-muted-foreground">L'ouvrage ne peut être publié qu'après le paiement des frais. Si tout est en ordre, envoyez à l'auteur le montant et les coordonnées de paiement.</p>}

      {form === null && open && fee?.status !== "paid" && fee?.status !== "waived" && (
        <div className="flex flex-wrap gap-2">
          {fee && <Button onClick={() => setForm("paid")} className="gap-1.5"><CheckCircle2 className="h-4 w-4" />Paiement reçu</Button>}
          {sentWhatsapp && (
            <Button variant="outline" asChild className="gap-1.5">
              <a href={sentWhatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" />Envoyer aussi par WhatsApp</a>
            </Button>
          )}
          <Button variant={fee ? "outline" : "default"} onClick={() => setForm("request")} className="gap-1.5">
            <Mail className="h-4 w-4" />{fee ? "Modifier ou renvoyer la demande" : "Demander le paiement à l'auteur"}
          </Button>
          <Button variant="ghost" onClick={() => setForm("waived")}>Offrir les frais</Button>
        </div>
      )}

      {form === "request" && (
        <div className="space-y-3 border-t pt-3">
          <div className="space-y-1.5">
            <Label htmlFor="fee-amount">Montant en USD *</Label>
            <Input id="fee-amount" inputMode="decimal" className="w-32" value={amountText} onChange={(e) => setTyped(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {pages ? `Volume : ${pages} pages. ` : ""}
              {perPage > 0 ? `Tarif : ${String(perPage).replace(".", ",")} USD par page.` : "Pour un calcul automatique, fixez le prix par page dans l'onglet Réglages."}
            </p>
          </div>
          {amount ? (
            <div className="space-y-1.5">
              <Label htmlFor="fee-message">Message pour l'auteur</Label>
              <Textarea id="fee-message" rows={16} maxLength={5000} value={message} onChange={(e) => setEdited(e.target.value)} />
              {mismatch && (
                <p className="text-destructive">
                  Le message ne contient plus la ligne « Montant : {feeText(amount)} USD ».{" "}
                  <button type="button" className="underline" onClick={() => setEdited(null)}>Remettre le message d'origine</button>
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {sub.status === "approved" ? "L'auteur reçoit ce message par e-mail." : "L'ouvrage passe à « Approuvé » et l'auteur reçoit ce message par e-mail."}
                {" "}Vous pourrez ensuite l'envoyer aussi par WhatsApp.
              </p>
            </div>
          ) : <p className="text-muted-foreground">Indiquez le montant : le message se prépare tout seul.</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setForm(null); setTyped(null); setEdited(null); }}>Annuler</Button>
            <Button onClick={sendRequest} disabled={!amount || mismatch || payLoading || message.trim().length < 20 || request.isPending} className="gap-1.5">
              {request.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}Envoyer à l'auteur
            </Button>
          </div>
        </div>
      )}

      {form === "paid" && (
        <div className="space-y-3 border-t pt-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fee-method">Moyen de paiement</Label>
              <select id="fee-method" value={method} onChange={(e) => setMethod(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {Object.entries(FEE_METHODS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fee-ref">Référence de la transaction{method !== "cash" && " *"}</Label>
              <Input id="fee-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={200} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Vérifiez d'abord que l'argent est bien arrivé. L'étape suivante vous propose de publier l'ouvrage.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setForm(null)}>Annuler</Button>
            <Button onClick={() => runSettle("paid")} disabled={settle.isPending || (method !== "cash" && !reference.trim())}>
              {settle.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer le paiement
            </Button>
          </div>
        </div>
      )}

      {form === "waived" && (
        <div className="space-y-3 border-t pt-3">
          <div className="space-y-1.5">
            <Label htmlFor="fee-reason">Pourquoi les frais sont-ils offerts ? *</Label>
            <Input id="fee-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setForm(null)}>Annuler</Button>
            <Button onClick={() => runSettle("waived")} disabled={settle.isPending || reason.trim().length < 5}>Confirmer</Button>
          </div>
        </div>
      )}
    </section>
  );
}
