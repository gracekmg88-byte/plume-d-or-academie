import { useState } from "react";
import { SlidersHorizontal, ArrowUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/contexts/LanguageContext";
import type { CatalogIndex } from "@/lib/catalog-index";

export type SortOption = "date_desc" | "date_asc" | "views_desc" | "views_asc" | "title_asc" | "title_desc";

export interface AdvancedFilterValues {
  author: string;
  sortBy: SortOption;
  /** Catalogage : classe (« 3 ») ou division Dewey (« 370 »), année, langue, établissement. */
  discipline?: string;
  year?: string;
  language?: string;
  institution?: string;
}

export const EMPTY_FILTERS: AdvancedFilterValues = { author: "", sortBy: "date_desc", discipline: "", year: "", language: "", institution: "" };

interface AdvancedFiltersProps {
  values: AdvancedFilterValues;
  onChange: (values: AdvancedFilterValues) => void;
  authors: string[];
  /** Index du catalogue (valeurs présentes dans la bibliothèque), pour les listes de filtres. */
  index?: CatalogIndex;
}

const sortLabels: Record<string, Record<SortOption, string>> = {
  fr: {
    date_desc: "Plus récent",
    date_asc: "Plus ancien",
    views_desc: "Plus consulté",
    views_asc: "Moins consulté",
    title_asc: "Titre A→Z",
    title_desc: "Titre Z→A",
  },
  en: {
    date_desc: "Newest",
    date_asc: "Oldest",
    views_desc: "Most viewed",
    views_asc: "Least viewed",
    title_asc: "Title A→Z",
    title_desc: "Title Z→A",
  },
};

export function AdvancedFilters({ values, onChange, authors, index }: AdvancedFiltersProps) {
  const hasCatalogFilter = !!(values.discipline || values.year || values.language || values.institution);
  const [open, setOpen] = useState(hasCatalogFilter);
  const { language } = useLanguage();
  const labels = sortLabels[language] || sortLabels.fr;
  const fr = language === "fr";

  const hasActiveFilters = values.author !== "" || values.sortBy !== "date_desc" || hasCatalogFilter;

  const handleReset = () => {
    onChange({ ...EMPTY_FILTERS });
  };

  const ALL = "__all__";
  const pick = (key: "discipline" | "year" | "language" | "institution", placeholder: string, options: { value: string; label: string; indent?: boolean }[], width = "w-[200px]") =>
    options.length > 0 && (
      <Select value={values[key] || ALL} onValueChange={(v) => onChange({ ...values, [key]: v === ALL ? "" : v })}>
        <SelectTrigger className={`${width} h-9`} aria-label={placeholder}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent className="max-h-80">
          <SelectItem value={ALL}>{placeholder}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} className={o.indent ? "pl-10" : "font-medium"}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button
          variant={open ? "default" : "outline"}
          size="sm"
          className="gap-2"
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal className="h-4 w-4" />
          {language === "fr" ? "Filtres" : "Filters"}
          {hasActiveFilters && (
            <span className="ml-1 h-2 w-2 rounded-full bg-primary-foreground" />
          )}
        </Button>

        {hasActiveFilters && (
          <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={handleReset}>
            <X className="h-3 w-3" />
            {language === "fr" ? "Réinitialiser" : "Reset"}
          </Button>
        )}
      </div>

      {open && (
        <div className="flex flex-wrap gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
          {/* Sort */}
          <Select
            value={values.sortBy}
            onValueChange={(v) => onChange({ ...values, sortBy: v as SortOption })}
          >
            <SelectTrigger className="w-[180px] h-9">
              <ArrowUpDown className="h-3.5 w-3.5 mr-2 shrink-0" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(labels).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Catalogage : discipline, année, langue, établissement (valeurs présentes seulement) */}
          {index &&
            pick(
              "discipline",
              fr ? "Toutes les disciplines" : "All subjects",
              index.disciplines.flatMap((g) => [
                { value: g.key, label: `${g.label} (${g.count})` },
                ...g.divisions.map((d) => ({ value: d.key, label: `${d.label} (${d.count})`, indent: true })),
              ]),
              "w-[260px]",
            )}
          {index && index.years.length > 1 && pick("year", fr ? "Toutes les années" : "All years", index.years.map((y) => ({ value: y.label, label: `${y.label} (${y.count})` })), "w-[170px]")}
          {index && index.languages.length > 1 && pick("language", fr ? "Toutes les langues" : "All languages", index.languages.map((l) => ({ value: l.key, label: `${l.label} (${l.count})` })), "w-[180px]")}
          {index && pick("institution", fr ? "Tous les établissements" : "All institutions", index.institutions.map((i) => ({ value: i.label, label: `${i.label} (${i.count})` })), "w-[240px]")}

          {/* Author filter */}
          {authors.length > 0 && (
            <Select
              value={values.author || "__all__"}
              onValueChange={(v) => onChange({ ...values, author: v === "__all__" ? "" : v })}
            >
              <SelectTrigger className="w-[200px] h-9">
                <SelectValue placeholder={language === "fr" ? "Tous les auteurs" : "All authors"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">
                  {language === "fr" ? "Tous les auteurs" : "All authors"}
                </SelectItem>
                {authors.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      )}
    </div>
  );
}
