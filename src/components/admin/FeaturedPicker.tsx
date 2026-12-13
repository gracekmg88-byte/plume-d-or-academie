import { useMemo, useState } from "react";
import { AlertTriangle, BookOpen, Loader2, Search, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { useAdminPublications } from "@/hooks/usePublications";
import { FEATURED_LIMIT, useSetFeaturedSelection } from "@/hooks/useFeaturedPublications";
import { cn } from "@/lib/utils";

const CATEGORIES: { value: string; label: string }[] = [
  { value: "all", label: "Tout" },
  { value: "livre", label: "Livres" },
  { value: "memoire", label: "Mémoires" },
  { value: "tfc", label: "TFC" },
  { value: "article", label: "Articles" },
];
const CATEGORY_LABEL: Record<string, string> = { livre: "Livre", memoire: "Mémoire", tfc: "TFC", article: "Article" };

/** Normalise pour une recherche sans accents ni majuscules. */
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Bouton « Choisir les ouvrages à la une » : l'administrateur coche les publications
 * qui passent dans le carrousel de la page d'accueil.
 */
export function FeaturedPicker() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" className="gap-2" onClick={() => setOpen(true)}>
        <Star className="h-4 w-4" /> Choisir les ouvrages à la une
      </Button>
      {open && <FeaturedPickerDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function FeaturedPickerDialog({ onClose }: { onClose: () => void }) {
  const { data: publications, isLoading } = useAdminPublications();
  const save = useSetFeaturedSelection();
  const published = useMemo(() => (publications ?? []).filter((p) => p.is_published), [publications]);
  // Toutes les publications marquées (même non publiées), pour que l'enregistrement reflète exactement la base.
  const previous = useMemo(() => (publications ?? []).filter((p) => p.is_featured).map((p) => p.id), [publications]);
  // Sélection en cours : initialisée avec l'état actuel dès que la liste est chargée.
  const [selected, setSelected] = useState<string[] | null>(null);
  const current = selected ?? previous;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [onlySelected, setOnlySelected] = useState(false);

  const visible = useMemo(() => {
    const q = norm(search.trim());
    const chosen = new Set(current);
    return published.filter((p) =>
      (category === "all" || p.category === category) &&
      (!onlySelected || chosen.has(p.id)) &&
      (!q || norm(p.title).includes(q) || norm(p.author || "").includes(q)),
    );
  }, [published, search, category, onlySelected, current]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const base = s ?? previous;
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    });

  const changed = current.length !== previous.length || current.some((id) => !previous.includes(id));
  const tooMany = current.length > FEATURED_LIMIT;

  const handleSave = async () => {
    try {
      const r = await save.mutateAsync({ selected: current, previous });
      toast.success(
        current.length === 0
          ? "Sélection vidée : le carrousel choisit maintenant les ouvrages automatiquement."
          : `Carrousel mis à jour : ${current.length} ouvrage${current.length > 1 ? "s" : ""} à la une (${r.added} ajouté${r.added > 1 ? "s" : ""}, ${r.removed} retiré${r.removed > 1 ? "s" : ""}).`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Enregistrement impossible");
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-w-2xl p-0 gap-0 max-h-[92vh] flex flex-col">
        <DialogHeader className="p-5 pb-3">
          <DialogTitle className="font-serif flex items-center gap-2">
            <Star className="h-5 w-5 text-yellow-500" /> Ouvrages à la une
          </DialogTitle>
          <DialogDescription>
            Cochez les publications à faire passer dans le carrousel de la page d'accueil (jusqu'à {FEATURED_LIMIT}).
            Sans aucune sélection, le carrousel les choisit automatiquement selon la popularité.
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher par titre ou auteur…" className="pl-9" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {CATEGORIES.map((c) => (
              <Button key={c.value} type="button" size="sm" variant={category === c.value ? "default" : "outline"} className="h-8" onClick={() => setCategory(c.value)}>
                {c.label}
              </Button>
            ))}
            <Button type="button" size="sm" variant={onlySelected ? "default" : "outline"} className="h-8 gap-1.5" onClick={() => setOnlySelected((v) => !v)}>
              <Star className="h-3.5 w-3.5" /> Cochés seulement
            </Button>
          </div>
          <div className={cn("flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm", tooMany ? "bg-amber-500/10 text-amber-800 dark:text-amber-300" : "bg-muted/50")}>
            <span className="font-medium">{current.length} sélectionné{current.length > 1 ? "s" : ""} / {FEATURED_LIMIT} affichés au maximum</span>
            {current.length > 0 && (
              <button type="button" className="text-xs underline text-muted-foreground hover:text-foreground" onClick={() => setSelected([])}>
                Tout décocher
              </button>
            )}
          </div>
          {tooMany && (
            <p className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              Seuls les {FEATURED_LIMIT} plus récents seront affichés. Décochez-en {current.length - FEATURED_LIMIT} pour tout montrer.
            </p>
          )}
        </div>

        <ScrollArea className="mt-3 h-[50vh] border-y">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement des publications…
            </div>
          ) : visible.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Aucune publication ne correspond.</p>
          ) : (
            <ul className="divide-y">
              {visible.map((p) => {
                const checked = current.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className={cn("flex cursor-pointer items-center gap-3 px-5 py-2.5 hover:bg-muted/40", checked && "bg-primary/5")}>
                      <Checkbox checked={checked} onCheckedChange={() => toggle(p.id)} aria-label={`À la une : ${p.title}`} />
                      <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-muted">
                        {p.cover_image_url ? (
                          <img src={p.cover_image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <BookOpen className="m-auto mt-4 h-5 w-5 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{p.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {CATEGORY_LABEL[p.category] ?? p.category} · {p.author}
                        </p>
                      </div>
                      {checked && <Star className="h-4 w-4 shrink-0 fill-yellow-400 text-yellow-500" />}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </ScrollArea>

        <DialogFooter className="p-4 gap-2 sm:gap-2">
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Annuler</Button>
          <Button onClick={handleSave} disabled={!changed || save.isPending || isLoading} className="gap-2">
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Enregistrer la sélection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
