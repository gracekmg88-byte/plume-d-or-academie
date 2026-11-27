import { useState } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Loader2, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  authorErrorMessage, formatUSD, PAYOUT_METHODS, useAuthorDashboard, useAuthorProgramSettings, useMyWithdrawals,
  useRequestWithdrawal, WITHDRAWAL_STATUS, type AuthorProfile, type WithdrawalStatus,
} from "@/hooks/useAuthorSpace";
import { cn } from "@/lib/utils";

const MOBILE = new Set(["mpesa", "airtel_money", "orange_money"]);

/** Demande de retrait (plafonnée au solde par le serveur) et historique des demandes. */
export function WithdrawalPanel({ profile }: { profile: AuthorProfile }) {
  const { data: dash } = useAuthorDashboard();
  const { data: settings } = useAuthorProgramSettings();
  const { data: requests = [], isLoading } = useMyWithdrawals();
  const request = useRequestWithdrawal();
  const min = Number(settings?.withdrawal_min_amount ?? 10);
  const delay = settings?.withdrawal_payout_days ?? "30";
  const available = Number(dash?.available ?? 0);

  const [form, setForm] = useState({
    amount: "", method: "mpesa", beneficiary: profile.legal_name ?? "", phone: profile.phone ?? "",
    bank: "", account: "", swift: "", other: "",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const amount = Number(form.amount.replace(",", "."));
  const details: Record<string, string> = MOBILE.has(form.method)
    ? { phone: form.phone.trim() }
    : form.method === "bank_transfer"
      ? { bank: form.bank.trim(), account: form.account.trim(), ...(form.swift.trim() ? { swift: form.swift.trim() } : {}) }
      : { details: form.other.trim() };
  const detailsOk = MOBILE.has(form.method) ? form.phone.trim().length >= 8
    : form.method === "bank_transfer" ? form.bank.trim().length >= 2 && form.account.trim().length >= 5 : form.other.trim().length >= 5;
  const amountOk = /^\d+([.,]\d{1,2})?$/.test(form.amount.trim()) && amount >= min && amount <= available;
  const canRequest = available >= min;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amountOk || !detailsOk || form.beneficiary.trim().length < 2) return;
    try {
      await request.mutateAsync({ authorProfileId: profile.id, amount, method: form.method, beneficiary_name: form.beneficiary.trim(), payment_details: details });
      toast.success("Demande de retrait envoyée");
      setForm((f) => ({ ...f, amount: "" }));
    } catch (err) {
      toast.error(authorErrorMessage(err));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-xl">Retirer mes gains</CardTitle>
        <CardDescription>
          Disponible : <strong className="text-foreground">{formatUSD(available)}</strong> · minimum {formatUSD(min)} ·
          paiement sous {delay} jours après approbation. Les frais de transfert éventuels vous sont indiqués avant paiement.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!canRequest ? (
          <p className="text-sm text-muted-foreground">Vous pourrez demander un retrait dès que votre solde disponible atteindra {formatUSD(min)}.</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="w-amount">Montant (USD) *</Label>
                <div className="flex gap-2">
                  <Input id="w-amount" inputMode="decimal" value={form.amount} onChange={set("amount")} placeholder={`${min} à ${available.toFixed(2)}`} />
                  <Button type="button" variant="outline" onClick={() => setForm((f) => ({ ...f, amount: available.toFixed(2) }))}>Tout</Button>
                </div>
                {form.amount && !amountOk && <p className="text-xs text-destructive">Entre {formatUSD(min)} et {formatUSD(available)}, au centime près.</p>}
              </div>
              <div className="space-y-1.5">
                <Label>Moyen de paiement *</Label>
                <Select value={form.method} onValueChange={(v) => setForm((f) => ({ ...f, method: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(PAYOUT_METHODS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="w-benef">Nom du bénéficiaire *</Label>
                <Input id="w-benef" value={form.beneficiary} onChange={set("beneficiary")} maxLength={200} />
              </div>
              {MOBILE.has(form.method) && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="w-phone">Numéro {PAYOUT_METHODS[form.method]} *</Label>
                  <Input id="w-phone" type="tel" value={form.phone} onChange={set("phone")} placeholder="+243…" maxLength={30} />
                </div>
              )}
              {form.method === "bank_transfer" && (
                <>
                  <div className="space-y-1.5"><Label htmlFor="w-bank">Banque *</Label><Input id="w-bank" value={form.bank} onChange={set("bank")} maxLength={120} /></div>
                  <div className="space-y-1.5"><Label htmlFor="w-swift">Code SWIFT/BIC</Label><Input id="w-swift" value={form.swift} onChange={set("swift")} maxLength={20} /></div>
                  <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="w-account">Numéro de compte ou IBAN *</Label><Input id="w-account" value={form.account} onChange={set("account")} maxLength={60} /></div>
                </>
              )}
              {form.method === "other" && (
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="w-other">Coordonnées de paiement *</Label><Input id="w-other" value={form.other} onChange={set("other")} maxLength={300} /></div>
              )}
            </div>
            <Button type="submit" className="gap-2" disabled={request.isPending || !amountOk || !detailsOk || form.beneficiary.trim().length < 2}>
              {request.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Demander le retrait
            </Button>
          </form>
        )}

        <div>
          <h4 className="text-sm font-semibold mb-2">Mes demandes</h4>
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune demande pour le moment.</p>
          ) : (
            <div className="space-y-2">
              {requests.map((r) => {
                const st = WITHDRAWAL_STATUS[r.status as WithdrawalStatus] ?? WITHDRAWAL_STATUS.pending;
                return (
                  <div key={r.id} className="rounded-lg border p-3 text-sm flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
                    <div className="min-w-0">
                      <div className="font-medium tabular-nums">{formatUSD(r.amount)} · {PAYOUT_METHODS[r.method] ?? r.method}</div>
                      <div className="text-xs text-muted-foreground"><span className="font-mono">{r.reference}</span> · {format(new Date(r.created_at), "d MMM yyyy", { locale: fr })}</div>
                      {r.admin_note && <div className={cn("text-xs mt-1", r.status === "rejected" ? "text-destructive" : "text-muted-foreground")}>{r.admin_note}</div>}
                    </div>
                    <Badge className={cn("border-0 w-fit", st.className)}>{st.label}</Badge>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
