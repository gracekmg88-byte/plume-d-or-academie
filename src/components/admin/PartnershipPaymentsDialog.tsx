import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatAmount, longDate, type PartnershipContract } from "@/lib/partnership";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Sommes reçues d'une université : elles entrent dans le fonds des auteurs du mois de réception. */
export function PartnershipPaymentsDialog({ contract, onClose }: { contract: PartnershipContract; onClose: () => void }) {
  const qc = useQueryClient();
  const key = ["partnership-payments", contract.id];
  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: key,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("partnership_payments").select("*").eq("contract_id", contract.id).order("received_on");
      if (error) throw error;
      return data ?? [];
    },
  });
  const [kind, setKind] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState("");
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const received = Math.round(rows.reduce((s, r) => s + Number(r.amount), 0) * 100) / 100;
  const value = Number(amount.replace(",", "."));
  const valid = Number.isFinite(value) && value > 0 && !!day;

  // Les tableaux de rémunération de l'administration doivent refléter le nouveau total.
  const refresh = () => qc.invalidateQueries();
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_partnership_payment_add", {
        _contract: contract.id, _amount: kind === "in" ? value : -value, _received_on: day, _method: method, _reference: reference,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(kind === "in" ? "Paiement enregistré" : "Remboursement enregistré"); setAmount(""); setReference(""); refresh(); },
    onError: (e: Error) => toast.error("Enregistrement impossible", { description: e.message }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("admin_partnership_payment_remove", { _payment: id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Ligne supprimée"); setRemoving(null); refresh(); },
    onError: (e: Error) => toast.error("Suppression impossible", { description: e.message }),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !add.isPending && !remove.isPending && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Paiements — {contract.terms.institution_name}</DialogTitle>
          <DialogDescription>
            Reçu : {formatAmount(received)} sur {formatAmount(contract.terms.amount)}. Chaque somme entre dans les revenus partagés avec les auteurs, pour le mois où elle est reçue.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (valid) add.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pp-kind">Opération</Label>
              <select id="pp-kind" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={kind} onChange={(e) => setKind(e.target.value === "out" ? "out" : "in")}>
                <option value="in">Paiement reçu</option>
                <option value="out">Remboursement à l'université</option>
              </select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="pp-amount">Montant (USD)</Label><Input id="pp-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="pp-day">Date</Label><Input id="pp-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="pp-method">Moyen de paiement (facultatif)</Label><Input id="pp-method" maxLength={80} placeholder="Virement, mobile money…" value={method} onChange={(e) => setMethod(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="pp-ref">Référence du paiement (facultatif)</Label><Input id="pp-ref" maxLength={160} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <Button type="submit" disabled={!valid || add.isPending}>{add.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Enregistrer</Button>
        </form>

        {isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p>
          : isError ? <p className="text-sm">Impossible de charger les paiements. <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Réessayer</Button></p>
          : rows.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Aucun paiement enregistré.</p>
          : (
            <ul className="divide-y divide-border rounded-lg border">
              {rows.map((r) => (
                <li key={r.id} className="p-3 flex flex-wrap items-center gap-2 text-sm">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-medium">{Number(r.amount) < 0 ? `Remboursement : ${formatAmount(-Number(r.amount))}` : formatAmount(Number(r.amount))}</p>
                    <p className="text-xs text-muted-foreground break-words">{[longDate(r.received_on), r.method, r.reference].filter(Boolean).join(" · ")}</p>
                  </div>
                  {removing === r.id ? <>
                    <Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}>Supprimer</Button>
                    <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>Annuler</Button>
                  </> : <Button size="icon" variant="ghost" className="text-destructive" aria-label="Supprimer cette ligne" onClick={() => setRemoving(r.id)}><Trash2 className="h-4 w-4" /></Button>}
                </li>
              ))}
            </ul>
          )}
      </DialogContent>
    </Dialog>
  );
}
