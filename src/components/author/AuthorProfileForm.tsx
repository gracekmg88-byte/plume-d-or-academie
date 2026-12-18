import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { authorErrorMessage, useSaveAuthorProfile, type AuthorProfile } from "@/hooks/useAuthorSpace";

interface Props {
  profile?: AuthorProfile | null;
  submitLabel: string;
  onDone?: () => void;
}

/** Demande du statut d'auteur, ou modification du profil d'un auteur. */
export function AuthorProfileForm({ profile, submitLabel, onDone }: Props) {
  const save = useSaveAuthorProfile();
  const [form, setForm] = useState({
    pen_name: profile?.pen_name ?? "",
    legal_name: profile?.legal_name ?? "",
    biography: profile?.biography ?? "",
    phone: profile?.phone ?? "",
    country: profile?.country ?? "",
    city: profile?.city ?? "",
  });
  // « Je publie sous mon vrai nom » : un seul champ, utilisé comme nom affiché ET comme nom légal.
  const [sameName, setSameName] = useState(() => {
    if (!profile) return true;
    const pen = (profile.pen_name ?? "").trim();
    const legal = (profile.legal_name ?? "").trim();
    // Égalité stricte : un enregistrement ne doit jamais modifier en douce le nom légal existant.
    return !legal || pen === legal;
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const toggleSameName = (checked: boolean) => {
    setSameName(checked);
    // En décochant, on pré-remplit le vrai nom avec le nom déjà saisi : l'auteur n'a qu'à changer le pseudonyme.
    if (!checked) setForm((f) => ({ ...f, legal_name: f.legal_name.trim() ? f.legal_name : f.pen_name }));
  };

  const legalName = sameName ? form.pen_name : form.legal_name;
  const valid = form.pen_name.trim().length >= 2 && legalName.trim().length >= 2 && form.biography.trim().length >= 30;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    try {
      await save.mutateAsync({
        id: profile?.id,
        pen_name: form.pen_name.trim(),
        legal_name: legalName.trim() || null,
        biography: form.biography.trim() || null,
        phone: form.phone.trim() || null,
        country: form.country.trim() || null,
        city: form.city.trim() || null,
      });
      toast.success(profile ? "Profil enregistré" : "Demande envoyée : l'équipe KMG va l'examiner.");
      onDone?.();
    } catch (err) {
      toast.error(authorErrorMessage(err));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-start gap-2">
        <Checkbox id="same_name" checked={sameName} onCheckedChange={(v) => toggleSameName(v === true)} className="mt-0.5" />
        <Label htmlFor="same_name" className="font-normal leading-snug cursor-pointer">
          Je publie sous mon vrai nom
          <span className="block text-xs text-muted-foreground">Décochez seulement si vous utilisez un pseudonyme (nom de plume).</span>
        </Label>
      </div>
      {sameName ? (
        <div className="space-y-1.5">
          <Label htmlFor="pen_name">Vos nom et prénom *</Label>
          <Input id="pen_name" value={form.pen_name} onChange={set("pen_name")} maxLength={200} required
            placeholder="Ex. : Jean Mukendi Kabasele" autoComplete="name" />
          <p className="text-xs text-muted-foreground">Affiché aux lecteurs sur vos ouvrages, et utilisé pour le contrat et les paiements.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pen_name">Nom affiché aux lecteurs (pseudonyme) *</Label>
            <Input id="pen_name" value={form.pen_name} onChange={set("pen_name")} maxLength={200} required
              placeholder="Ex. : Plume d'Or" />
            <p className="text-xs text-muted-foreground">Le nom qui apparaîtra sur vos ouvrages.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="legal_name">Votre vrai nom (comme sur votre pièce d'identité) *</Label>
            <Input id="legal_name" value={form.legal_name} onChange={set("legal_name")} maxLength={200} required
              placeholder="Ex. : Jean Mukendi Kabasele" autoComplete="name" />
            <p className="text-xs text-muted-foreground">Sert au contrat et aux paiements. Jamais montré aux lecteurs.</p>
          </div>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="biography">Biographie *</Label>
        <Textarea id="biography" value={form.biography} onChange={set("biography")} rows={5} maxLength={10000}
          placeholder="Parcours, domaines d'écriture, publications précédentes…" />
        <p className="text-xs text-muted-foreground">{form.biography.trim().length < 30 ? "Au moins 30 caractères." : `${form.biography.length} caractères`}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="phone">Téléphone</Label>
          <Input id="phone" type="tel" value={form.phone} onChange={set("phone")} maxLength={40} placeholder="+243…" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="country">Pays</Label>
          <Input id="country" value={form.country} onChange={set("country")} maxLength={80} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="city">Ville</Label>
          <Input id="city" value={form.city} onChange={set("city")} maxLength={80} />
        </div>
      </div>
      <Button type="submit" disabled={!valid || save.isPending} className="w-full sm:w-auto">
        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {submitLabel}
      </Button>
    </form>
  );
}
