import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowDown, ArrowUp, Download, Loader2, Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import type { Certificate } from "@/hooks/useCertificate";

/**
 * Comité d'encadrement scientifique et éditorial : liste des membres (gérée ici) et attestation
 * PDF délivrée pour chaque article certifié (générée par la fonction generate-certificate).
 */
export interface CommitteeMember {
  id: string;
  honorific: string;
  full_name: string;
  role: string;
  affiliation: string;
  sort_order: number;
  active: boolean;
}
export interface CommitteeAttestation {
  id: string;
  publication_id: string;
  certificate_number: string;
  members: { id: string; honorific: string; full_name: string; role: string; affiliation: string }[];
  issued_at: string;
  updated_at: string;
}

export const MAX_COMMITTEE_MEMBERS = 12;
const ROLES = ["Président", "Présidente", "Vice-président", "Vice-présidente", "Rapporteur", "Secrétaire scientifique", "Membre"];
const HONORIFICS = ["Prof.", "Dr", "CT", "Ass.", "Me", "M.", "Mme"];

export const memberName = (m: { honorific: string; full_name: string }) =>
  [m.honorific, m.full_name].map((x) => (x ?? "").trim()).filter(Boolean).join(" ");

export function useCommitteeMembers() {
  return useQuery({
    queryKey: ["committee-members"],
    queryFn: async () => {
      const { data, error } = await supabase.from("editorial_committee_members").select("*")
        .order("sort_order", { ascending: true }).order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CommitteeMember[];
    },
  });
}

export function useCommitteeAttestations() {
  return useQuery({
    queryKey: ["committee-attestations"],
    queryFn: async () => {
      const { data, error } = await supabase.from("committee_attestations").select("*");
      if (error) throw error;
      return (data ?? []) as unknown as CommitteeAttestation[];
    },
  });
}

async function invokeCommittee(body: Record<string, unknown>): Promise<{ url: string }> {
  const { data, error } = await supabase.functions.invoke("generate-certificate", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const parsed = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
    throw new Error(parsed?.error || error.message);
  }
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as { url: string };
}

function openDownload(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const EMPTY = { honorific: "Prof.", full_name: "", role: "Membre", affiliation: "" };

/** Carte « Comité d'encadrement » : ajouter, modifier, ordonner, désactiver ou retirer les membres. */
export function CommitteeMembersCard() {
  const qc = useQueryClient();
  const { data: members = [], isLoading } = useCommitteeMembers();
  const [editing, setEditing] = useState<CommitteeMember | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [removing, setRemoving] = useState<CommitteeMember | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["committee-members"] });
  const save = useMutation({
    mutationFn: async () => {
      const row = {
        honorific: form.honorific.trim(), full_name: form.full_name.trim(),
        role: form.role.trim() || "Membre", affiliation: form.affiliation.trim(),
      };
      if (row.full_name.length < 2) throw new Error("Indiquez le nom complet");
      if (editing) {
        const { error } = await supabase.from("editorial_committee_members")
          .update({ ...row, updated_at: new Date().toISOString() }).eq("id", editing.id);
        if (error) throw error;
      } else {
        const next = members.reduce((m, x) => Math.max(m, x.sort_order), 0) + 1;
        const { error } = await supabase.from("editorial_committee_members").insert({ ...row, sort_order: next });
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success(editing ? "Membre modifié" : "Membre ajouté"); setEditing(null); setCreating(false); refresh(); },
    onError: (e: Error) => toast.error("Enregistrement impossible", { description: e.message }),
  });
  const patch = useMutation({
    mutationFn: async (rows: { id: string; changes: Partial<CommitteeMember> }[]) => {
      for (const r of rows) {
        const { error } = await supabase.from("editorial_committee_members").update(r.changes).eq("id", r.id);
        if (error) throw error;
      }
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error("Modification impossible", { description: e.message }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("editorial_committee_members").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Membre retiré du comité"); setRemoving(null); refresh(); },
    onError: (e: Error) => toast.error("Suppression impossible", { description: e.message }),
  });

  const openForm = (m: CommitteeMember | null) => {
    setEditing(m);
    setCreating(!m);
    setForm(m ? { honorific: m.honorific, full_name: m.full_name, role: m.role, affiliation: m.affiliation } : EMPTY);
  };
  const move = (i: number, dir: -1 | 1) => {
    const a = members[i], b = members[i + dir];
    if (!a || !b) return;
    patch.mutate([{ id: a.id, changes: { sort_order: b.sort_order } }, { id: b.id, changes: { sort_order: a.sort_order === b.sort_order ? b.sort_order - dir : a.sort_order } }]);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Comité d'encadrement scientifique et éditorial</CardTitle>
        <Button size="sm" onClick={() => openForm(null)}><Plus className="h-4 w-4 mr-1" /> Ajouter un membre</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Ces membres figurent sur l'attestation remise avec le certificat des <b>articles scientifiques</b>. L'ordre de la liste est
          celui du document. Un membre désactivé n'est plus proposé, mais reste sur les attestations déjà délivrées.
        </p>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Chargement…</p>
        ) : members.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Aucun membre pour l'instant. Commencez par « Ajouter un membre ».</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border">
            {members.map((m, i) => (
              <li key={m.id} className={`flex items-center gap-2 p-3 ${m.active ? "" : "opacity-60"}`}>
                <div className="flex flex-col">
                  <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Monter" disabled={i === 0 || patch.isPending} onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Descendre" disabled={i === members.length - 1 || patch.isPending} onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{memberName(m)}</p>
                  <p className="text-xs text-muted-foreground truncate"><i>{m.role}</i>{m.affiliation && <> · {m.affiliation}</>}</p>
                </div>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Switch checked={m.active} onCheckedChange={(v) => patch.mutate([{ id: m.id, changes: { active: v } }])} aria-label="Actif" />
                  {m.active ? "Actif" : "Inactif"}
                </label>
                <Button size="icon" variant="ghost" aria-label="Modifier" onClick={() => openForm(m)}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label="Retirer" className="text-destructive" onClick={() => setRemoving(m)}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={creating || !!editing} onOpenChange={(o) => { if (!o && !save.isPending) { setEditing(null); setCreating(false); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Modifier le membre" : "Nouveau membre du comité"}</DialogTitle>
            <DialogDescription>Tel qu'il apparaîtra sur l'attestation.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-[7rem_1fr] gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="cm-hon">Titre</Label>
                <Input id="cm-hon" list="cm-hon-list" value={form.honorific} maxLength={40} onChange={(e) => setForm({ ...form, honorific: e.target.value })} />
                <datalist id="cm-hon-list">{HONORIFICS.map((h) => <option key={h} value={h} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cm-name">Nom complet *</Label>
                <Input id="cm-name" value={form.full_name} maxLength={120} placeholder="Ex. Jean-Pierre Mukendi Kabasele" onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-role">Qualité dans le comité</Label>
              <Input id="cm-role" list="cm-role-list" value={form.role} maxLength={80} onChange={(e) => setForm({ ...form, role: e.target.value })} />
              <datalist id="cm-role-list">{ROLES.map((r) => <option key={r} value={r} />)}</datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-aff">Établissement / spécialité</Label>
              <Input id="cm-aff" value={form.affiliation} maxLength={160} placeholder="Ex. Université de Kinshasa, Faculté de Droit" onChange={(e) => setForm({ ...form, affiliation: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={save.isPending} onClick={() => { setEditing(null); setCreating(false); }}>Annuler</Button>
            <Button disabled={save.isPending || form.full_name.trim().length < 2} onClick={() => save.mutate()}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removing} onOpenChange={(o) => !o && !remove.isPending && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Retirer {removing && memberName(removing)} du comité ?</DialogTitle>
            <DialogDescription>
              Il ne sera plus proposé pour les prochaines attestations. Les attestations déjà délivrées gardent son nom.
              Pour le garder en réserve, préférez « Inactif ».
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>Annuler</Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing.id)}>
              {remove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Retirer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Fenêtre « Comité » d'un certificat d'article : choix des membres, génération, téléchargement. */
export function CommitteeAttestationDialog({ cert, attestation, onClose }: {
  cert: Certificate | null;
  attestation?: CommitteeAttestation;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { data: members = [] } = useCommitteeMembers();
  const active = useMemo(() => members.filter((m) => m.active), [members]);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  // Par défaut : les membres de l'attestation déjà délivrée, sinon tout le comité actif.
  useEffect(() => {
    if (!cert) return;
    const previous = attestation?.members.map((m) => m.id).filter((id) => active.some((a) => a.id === id)) ?? [];
    setChecked(new Set(previous.length ? previous : active.slice(0, MAX_COMMITTEE_MEMBERS).map((m) => m.id)));
  }, [cert, attestation, active]);

  const generate = useMutation({
    mutationFn: () => invokeCommittee({ action: "committee", publication_id: cert!.publication_id, member_ids: [...checked] }),
    onSuccess: (r) => {
      toast.success(attestation ? "Attestation régénérée" : "Attestation générée");
      qc.invalidateQueries({ queryKey: ["committee-attestations"] });
      openDownload(r.url);
    },
    onError: (e: Error) => toast.error("Génération impossible", { description: e.message }),
  });
  const download = useMutation({
    mutationFn: () => invokeCommittee({ action: "committee_download", publication_id: cert!.publication_id }),
    onSuccess: (r) => openDownload(r.url),
    onError: (e: Error) => toast.error("Téléchargement impossible", { description: e.message }),
  });
  const busy = generate.isPending || download.isPending;
  const toggle = (id: string, on: boolean) => setChecked((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  return (
    <Dialog open={!!cert} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Comité d'encadrement scientifique et éditorial</DialogTitle>
          <DialogDescription>« {cert?.publication_title} » — {cert?.certificate_number}</DialogDescription>
        </DialogHeader>
        {attestation && (
          <p className="rounded-lg bg-muted/60 p-2 text-xs">
            Attestation délivrée le {format(new Date(attestation.issued_at), "d MMMM yyyy", { locale: fr })}
            {new Date(attestation.updated_at).getTime() - new Date(attestation.issued_at).getTime() > 60_000 && <> (mise à jour le {format(new Date(attestation.updated_at), "d MMM yyyy", { locale: fr })})</>}
            , {attestation.members.length} membre{attestation.members.length > 1 ? "s" : ""}.
          </p>
        )}
        {active.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Aucun membre actif. Ajoutez d'abord les membres dans la carte « Comité d'encadrement » de cette page.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-medium">Membres ayant encadré cet article ({checked.size}/{MAX_COMMITTEE_MEMBERS} max.)</p>
            <ul className="max-h-72 overflow-y-auto divide-y divide-border rounded-lg border">
              {active.map((m) => (
                <li key={m.id}>
                  <label className="flex items-start gap-3 p-2.5 cursor-pointer">
                    <Checkbox className="mt-0.5" checked={checked.has(m.id)}
                      disabled={!checked.has(m.id) && checked.size >= MAX_COMMITTEE_MEMBERS}
                      onCheckedChange={(v) => toggle(m.id, v === true)} />
                    <span className="min-w-0 text-sm">
                      <span className="font-medium">{memberName(m)}</span>
                      <span className="block text-xs text-muted-foreground"><i>{m.role}</i>{m.affiliation && <> · {m.affiliation}</>}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          {attestation && (
            <Button variant="outline" disabled={busy} onClick={() => download.mutate()}>
              {download.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Télécharger
            </Button>
          )}
          <Button disabled={busy || checked.size === 0} onClick={() => generate.mutate()}>
            {generate.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {attestation ? "Régénérer l'attestation" : "Générer l'attestation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
