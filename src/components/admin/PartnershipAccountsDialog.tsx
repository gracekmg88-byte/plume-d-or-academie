import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { decodeList, parseBeneficiaries } from "@/lib/beneficiary-list";
import type { PartnershipContract } from "@/lib/partnership";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Row {
  id: string;
  email: string;
  full_name: string;
  subscription_id: string | null;
  subscriptions: { status: string; expires_at: string | null } | null;
}

const PAGE = 1000; // limite de lignes par réponse de Supabase

async function fetchRows(contractId: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("partnership_beneficiaries")
      .select("id, email, full_name, subscription_id, subscriptions(status, expires_at)")
      .eq("contract_id", contractId).order("email").range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as Row[]));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

const state = (r: Row) =>
  !r.subscription_id ? "En attente d'inscription"
    : r.subscriptions?.status === "active" ? "Premium ouvert"
      : r.subscriptions?.status === "revoked" ? "Accès retiré" : "Terminé";

/** Comptes Premium d'un contrat signé : ajout par liste, suivi, retrait. */
export function PartnershipAccountsDialog({ contract, onClose }: { contract: PartnershipContract; onClose: () => void }) {
  const qc = useQueryClient();
  const key = ["partnership-beneficiaries", contract.id];
  const { data: rows = [], isLoading, isError, refetch } = useQuery({ queryKey: key, queryFn: () => fetchRows(contract.id), staleTime: 0 });
  const [text, setText] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const parsed = useMemo(() => parseBeneficiaries(text), [text]);
  const known = useMemo(() => new Set(rows.map((r) => r.email)), [rows]);
  const fresh = parsed.people.filter((p) => !known.has(p.email));
  const left = contract.terms.accounts - rows.length;
  const pending = rows.filter((r) => !r.subscription_id);
  const signed = contract.status === "signed";

  const add = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("admin_partnership_add", { _contract: contract.id, _people: fresh as unknown as Json });
      if (error) throw error;
      return data as unknown as { added: number; activated: number };
    },
    onSuccess: (r) => {
      toast.success(`${r.added} personne(s) ajoutée(s)`, { description: `${r.activated} compte(s) Premium ouvert(s) maintenant. Les autres s'ouvriront après l'inscription.` });
      setText("");
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error("Ajout impossible", { description: e.message }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("admin_partnership_remove", { _beneficiary: id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Personne retirée"); setRemoving(null); qc.invalidateQueries({ queryKey: key }); },
    onError: (e: Error) => toast.error("Retrait impossible", { description: e.message }),
  });

  const copyPending = async () => {
    try { await navigator.clipboard.writeText(pending.map((r) => r.email).join("\n")); toast.success("Adresses copiées"); }
    catch { toast.error("Copie impossible"); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !add.isPending && !remove.isPending && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Comptes Premium — {contract.terms.institution_name}</DialogTitle>
          <DialogDescription>
            {rows.length} sur {contract.terms.accounts} comptes utilisés. L'accès prend fin avec le contrat.
          </DialogDescription>
        </DialogHeader>

        {signed && (
          <div className="space-y-2">
            <Label htmlFor="pb-list">Ajouter une liste (une personne par ligne : nom et adresse e-mail)</Label>
            <Textarea id="pb-list" rows={5} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={"Collez ici les colonnes copiées depuis Excel\nJean Kalala ; jean@exemple.cd"} />
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="sm" variant="outline">
                <label className="cursor-pointer"><Upload className="h-4 w-4 mr-1" />Importer un fichier CSV
                  <input type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) setText(decodeList(await file.arrayBuffer()));
                  }} />
                </label>
              </Button>
              <Button size="sm" disabled={isLoading || isError || !fresh.length || fresh.length > left || add.isPending} onClick={() => add.mutate()}>
                {add.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}{fresh.length ? `Ouvrir ${fresh.length} compte${fresh.length > 1 ? "s" : ""}` : "Ouvrir les comptes"}
              </Button>
            </div>
            {text.trim() && (
              <div className="rounded-lg bg-muted/60 p-3 text-sm space-y-1" role="status">
                <p>{fresh.length} nouvelle(s) personne(s){parsed.duplicates > 0 && `, ${parsed.duplicates} doublon(s) ignoré(s)`}{parsed.people.length > fresh.length && `, ${parsed.people.length - fresh.length} déjà dans la liste`}.</p>
                {fresh.length > left && <p className="text-destructive">Il reste {Math.max(0, left)} compte(s) dans ce contrat : raccourcissez la liste.</p>}
                {parsed.rejected.length > 0 && <p className="text-destructive break-words">Sans adresse valable : {parsed.rejected.slice(0, 5).join(" · ")}{parsed.rejected.length > 5 && ` et ${parsed.rejected.length - 5} autre(s)`}</p>}
              </div>
            )}
          </div>
        )}

        {pending.length > 0 && signed && (
          <div className="rounded-lg border p-3 text-sm space-y-2">
            <p>{pending.length} personne(s) n'ont pas encore de compte. Elles doivent s'inscrire sur KMG Bibliothèque <b>avec l'adresse de la liste</b> et la confirmer ; leur accès Premium s'ouvre alors en 5 minutes environ.</p>
            <Button size="sm" variant="outline" onClick={copyPending}><Copy className="h-4 w-4 mr-1" />Copier leurs adresses</Button>
          </div>
        )}

        {isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p>
          : isError ? <p className="text-sm">Impossible de charger la liste. <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Réessayer</Button></p>
          : rows.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Personne dans la liste pour l'instant.</p>
          : (
            <ul className="divide-y divide-border rounded-lg border max-h-80 overflow-y-auto">
              {rows.map((r) => (
                <li key={r.id} className="p-3 flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="text-sm font-medium break-words">{r.full_name || r.email}</p>
                    {r.full_name && <p className="text-xs text-muted-foreground break-all">{r.email}</p>}
                  </div>
                  <Badge variant={state(r) === "Premium ouvert" ? "default" : "secondary"}>{state(r)}</Badge>
                  {signed && (removing === r.id ? (
                    <span className="flex gap-1">
                      <Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}>Retirer l'accès</Button>
                      <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>Annuler</Button>
                    </span>
                  ) : (
                    <Button size="icon" variant="ghost" className="text-destructive" aria-label={`Retirer ${r.email}`} onClick={() => setRemoving(r.id)}><Trash2 className="h-4 w-4" /></Button>
                  ))}
                </li>
              ))}
            </ul>
          )}
      </DialogContent>
    </Dialog>
  );
}
