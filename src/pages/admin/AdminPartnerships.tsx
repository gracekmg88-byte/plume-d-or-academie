import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Banknote, Crown, Download, FileSignature, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import {
  PARTNERSHIP_OFFERS, STATUS_LABEL, applyOffer, emptyTerms, formatAmount, longDate, missingFields,
  type ContractStatus, type ContractTerms, type PartnershipContract,
} from "@/lib/partnership";
import { PartnershipAccountsDialog } from "@/components/admin/PartnershipAccountsDialog";
import { PartnershipPaymentsDialog } from "@/components/admin/PartnershipPaymentsDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const KEY = ["partnership-contracts"];

function useContracts() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("partnership_contracts").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as PartnershipContract[];
    },
  });
}

type TextKey = { [K in keyof ContractTerms]: ContractTerms[K] extends string ? K : never }[keyof ContractTerms];
type NumberKey = "amount" | "duration_months" | "accounts" | "works";
type Confirm = { contract: PartnershipContract; action: "sent" | "draft" | "signed" | "terminated" | "delete" };

const CONFIRM: Record<Confirm["action"], { title: string; text: string; button: string }> = {
  sent: { title: "Marquer ce contrat comme envoyé ?", text: "Le contrat ne sera plus modifiable, sauf si vous le remettez en brouillon. Aucun e-mail n'est envoyé : transmettez vous-même le PDF à l'université.", button: "Marquer comme envoyé" },
  draft: { title: "Remettre ce contrat en brouillon ?", text: "Vous pourrez de nouveau le modifier. Pensez à renvoyer le nouveau PDF à l'université.", button: "Remettre en brouillon" },
  signed: { title: "Le contrat est signé par les deux parties ?", text: "Il sera figé définitivement : ni modification ni suppression.", button: "Oui, il est signé" },
  terminated: { title: "Résilier ce contrat ?", text: "Il restera dans la liste avec la mention « Résilié ». Cette action est définitive et ferme les accès Premium ouverts par ce contrat.", button: "Résilier" },
  delete: { title: "Supprimer ce brouillon ?", text: "Le brouillon sera effacé définitivement.", button: "Supprimer" },
};

export default function AdminPartnerships() {
  const qc = useQueryClient();
  const { data: contracts = [], isLoading, isError, refetch } = useContracts();
  const [form, setForm] = useState<{ id: string | null; terms: ContractTerms } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [accounts, setAccounts] = useState<PartnershipContract | null>(null);
  const [payments, setPayments] = useState<PartnershipContract | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });

  const save = useMutation({
    mutationFn: async ({ id, terms }: { id: string | null; terms: ContractTerms }) => {
      const json = terms as unknown as Json;
      const { error } = id
        ? await supabase.from("partnership_contracts").update({ terms: json }).eq("id", id).select("id").single()
        : await supabase.from("partnership_contracts").insert({ terms: json }).select("id").single();
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Contrat enregistré", { description: "Vous pouvez télécharger le PDF." }); setForm(null); refresh(); },
    onError: (e: Error) => toast.error("Enregistrement impossible", { description: e.message }),
  });
  const act = useMutation({
    mutationFn: async ({ contract, action }: Confirm) => {
      const { error } = action === "delete"
        ? await supabase.from("partnership_contracts").delete().eq("id", contract.id).select("id").single()
        : await supabase.from("partnership_contracts").update({ status: action }).eq("id", contract.id).select("id").single();
      if (error) throw error;
    },
    onSuccess: () => { toast.success("C'est fait"); setConfirm(null); refresh(); },
    onError: (e: Error) => toast.error("Action impossible", { description: e.message }),
  });

  const download = async (c: PartnershipContract) => {
    setDownloading(c.id);
    try {
      const { downloadPartnershipPdf } = await import("@/lib/partnership-pdf");
      await downloadPartnershipPdf(c);
    } catch (e) {
      toast.error("Génération du PDF impossible", { description: (e as Error).message });
    } finally {
      setDownloading(null);
    }
  };

  const set = (patch: Partial<ContractTerms>) => setForm((f) => f && { ...f, terms: { ...f.terms, ...patch } });
  const text = (k: TextKey, label: string, o: { type?: string; placeholder?: string; max?: number } = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`pc-${k}`}>{label}</Label>
      <Input id={`pc-${k}`} type={o.type ?? "text"} placeholder={o.placeholder} maxLength={o.max ?? 200}
        value={form!.terms[k] as string} onChange={(e) => set({ [k]: e.target.value } as Partial<ContractTerms>)} />
    </div>
  );
  const number = (k: NumberKey, label: string, min = 0, max = 999_999) => (
    <div className="space-y-1.5">
      <Label htmlFor={`pc-${k}`}>{label}</Label>
      <Input id={`pc-${k}`} type="number" inputMode="numeric" min={min} max={max} value={form!.terms[k]}
        onChange={(e) => set({ [k]: Math.min(max, Math.max(min, Math.floor(Number(e.target.value) || 0))) })} />
    </div>
  );
  const missing = form ? missingFields(form.terms) : [];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/40 bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex flex-wrap items-center gap-3">
          <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE}>
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-2" />Dashboard</Button>
          </Link>
          <h1 className="text-xl font-bold flex items-center gap-2"><FileSignature className="h-5 w-5 text-primary" /> Partenariats</h1>
          <Button size="sm" className="ml-auto" disabled={isLoading || isError}
            onClick={() => setForm({ id: null, terms: emptyTerms(contracts[0]?.terms) })}>
            <Plus className="h-4 w-4 mr-1" />Nouveau contrat
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 space-y-4">
        <p className="text-sm text-muted-foreground">
          Remplissez le contrat, téléchargez le PDF, envoyez-le à l'université, puis notez ici sa signature.
          Le guide à transmettre aux universités : <Link to="/partenariat-universites" className="text-primary underline underline-offset-2">page Partenariat universités</Link>.
        </p>
        {isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p>
          : isError ? (
            <div className="rounded-lg border border-dashed p-4 text-sm">Impossible de charger les contrats. <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Réessayer</Button></div>
          ) : contracts.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">Aucun contrat pour l'instant. Commencez par « Nouveau contrat ».</p>
          ) : contracts.map((c) => (
            <Card key={c.id}>
              <CardContent className="p-4 flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-semibold">{c.terms.institution_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {c.reference} · {c.terms.offer_name} · {c.terms.amount ? formatAmount(c.terms.amount) : "gratuit"} · {c.terms.duration_months} mois dès le {longDate(c.terms.start_date) || "(date à fixer)"}
                  </p>
                </div>
                <Badge variant={c.status === "signed" ? "default" : c.status === "terminated" ? "destructive" : "secondary"}>{STATUS_LABEL[c.status as ContractStatus]}</Badge>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={downloading === c.id} onClick={() => download(c)}>
                    {downloading === c.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}PDF
                  </Button>
                  {(c.status === "signed" || c.status === "terminated") && c.terms.amount > 0 && (
                    <Button size="sm" variant="outline" onClick={() => setPayments(c)}><Banknote className="h-4 w-4 mr-1" />Paiements</Button>
                  )}
                  {(c.status === "signed" || c.status === "terminated") && (
                    <Button size="sm" variant="outline" onClick={() => setAccounts(c)}><Crown className="h-4 w-4 mr-1" />Comptes Premium</Button>
                  )}
                  {c.status === "draft" && <>
                    <Button size="sm" variant="outline" onClick={() => setForm({ id: c.id, terms: { ...emptyTerms(), ...c.terms } })}><Pencil className="h-4 w-4 mr-1" />Modifier</Button>
                    <Button size="sm" onClick={() => setConfirm({ contract: c, action: "sent" })}>Marquer envoyé</Button>
                    <Button size="icon" variant="ghost" className="h-9 w-9 text-destructive" aria-label="Supprimer le brouillon" onClick={() => setConfirm({ contract: c, action: "delete" })}><Trash2 className="h-4 w-4" /></Button>
                  </>}
                  {c.status === "sent" && <>
                    <Button size="sm" variant="outline" onClick={() => setConfirm({ contract: c, action: "draft" })}>Remettre en brouillon</Button>
                    <Button size="sm" onClick={() => setConfirm({ contract: c, action: "signed" })}>Marquer signé</Button>
                  </>}
                  {c.status === "signed" && <Button size="sm" variant="outline" onClick={() => setConfirm({ contract: c, action: "terminated" })}>Résilier</Button>}
                </div>
              </CardContent>
            </Card>
          ))}
      </main>

      <Dialog open={!!form} onOpenChange={(o) => !o && !save.isPending && setForm(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Modifier le contrat" : "Nouveau contrat de partenariat"}</DialogTitle>
            <DialogDescription>Une information laissée vide est imprimée en pointillés ; les informations légales de KMG, elles, n'apparaissent que si vous les remplissez.</DialogDescription>
          </DialogHeader>
          {form && (
            <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save.mutate(form); }}>
              <fieldset className="space-y-3">
                <legend className="font-semibold mb-2">L'université</legend>
                {text("institution_name", "Nom de l'université *")}
                {text("institution_address", "Adresse complète")}
                <div className="grid gap-3 sm:grid-cols-2">
                  {text("signatory_name", "Nom du signataire")}
                  {text("signatory_title", "Fonction du signataire", { placeholder: "Recteur, Directeur général…" })}
                  {text("institution_email", "E-mail", { type: "email" })}
                  {text("institution_phone", "Téléphone", { max: 40 })}
                </div>
                {text("institution_legal_ref", "Arrêté d'agrément ou référence légale (facultatif)")}
              </fieldset>

              <fieldset className="space-y-3">
                <legend className="font-semibold mb-2">La formule</legend>
                <div className="flex flex-wrap gap-2">
                  {PARTNERSHIP_OFFERS.map((o) => (
                    <Button key={o.code} type="button" size="sm" variant={form.terms.offer_name === o.name ? "default" : "outline"}
                      onClick={() => setForm({ ...form, terms: applyOffer(form.terms, o) })}>
                      {o.name} · {o.amount ? formatAmount(o.amount) : "gratuit"}
                    </Button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {number("amount", "Prix total (USD)")}
                  {number("duration_months", "Durée (mois)", 1, 60)}
                  {number("accounts", "Comptes Premium inclus")}
                  {number("works", "Travaux publiés inclus")}
                  {text("start_date", "Date de début", { type: "date" })}
                  <div className="space-y-1.5">
                    <Label htmlFor="pc-payment">Paiement</Label>
                    <select id="pc-payment" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.terms.payment}
                      onChange={(e) => set({ payment: e.target.value === "twice" ? "twice" : "once" })}>
                      <option value="once">En une fois</option>
                      <option value="twice">En deux tranches</option>
                    </select>
                  </div>
                </div>
              </fieldset>

              <fieldset className="space-y-3">
                <legend className="font-semibold mb-2">KMG (repris automatiquement au contrat suivant)</legend>
                {text("kmg_name", "Raison sociale")}
                {text("kmg_address", "Adresse du siège (facultatif)")}
                <div className="grid gap-3 sm:grid-cols-2">
                  {text("kmg_rccm", "RCCM (facultatif)")}
                  {text("kmg_id_nat", "Id. Nat. (facultatif)")}
                  {text("kmg_tax_id", "Numéro d'impôt (facultatif)")}
                  {text("jurisdiction", "Ville des tribunaux compétents")}
                  {text("kmg_signatory_name", "Signataire")}
                  {text("kmg_signatory_title", "Fonction")}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <Label htmlFor="pc-special">Clauses particulières négociées (facultatif)</Label>
                <Textarea id="pc-special" rows={3} maxLength={4000} value={form.terms.special_terms} onChange={(e) => set({ special_terms: e.target.value })} />
              </div>

              {missing.length > 0 && <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">Encore vide : {missing.join(", ")}.</p>}
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setForm(null)}>Annuler</Button>
                <Button type="submit" disabled={save.isPending || form.terms.institution_name.trim().length < 2}>
                  {save.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enregistrer le contrat
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {payments && <PartnershipPaymentsDialog contract={payments} onClose={() => setPayments(null)} />}
      {accounts && <PartnershipAccountsDialog contract={accounts} onClose={() => setAccounts(null)} />}

      <Dialog open={!!confirm} onOpenChange={(o) => !o && !act.isPending && setConfirm(null)}>
        <DialogContent>
          {confirm && <>
            <DialogHeader>
              <DialogTitle>{CONFIRM[confirm.action].title}</DialogTitle>
              <DialogDescription>{confirm.contract.reference} — {confirm.contract.terms.institution_name}. {CONFIRM[confirm.action].text}</DialogDescription>
            </DialogHeader>
            {confirm.action === "sent" && !contracts.some((c) => c.status === "signed") && (
              <p className="rounded-lg bg-muted/60 p-3 text-sm">Avant votre première signature, faites relire le contrat par un juriste.</p>
            )}
            {confirm.action === "sent" && missingFields(confirm.contract.terms).length > 0 && (
              <p className="rounded-lg bg-muted/60 p-3 text-sm">Attention, encore vide : {missingFields(confirm.contract.terms).join(", ")}.</p>
            )}
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" disabled={act.isPending} onClick={() => setConfirm(null)}>Annuler</Button>
              <Button variant={["delete", "terminated"].includes(confirm.action) ? "destructive" : "default"} disabled={act.isPending} onClick={() => act.mutate(confirm)}>
                {act.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}{CONFIRM[confirm.action].button}
              </Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
