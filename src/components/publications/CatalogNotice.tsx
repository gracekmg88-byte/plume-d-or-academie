// Notice bibliographique de la fiche publique : les informations de catalogage d'un ouvrage,
// présentées comme dans un catalogue de bibliothèque. Seules les rubriques remplies s'affichent.
// Repliée par défaut (bloc « Voir la notice ») ; le texte reste dans la page pour les moteurs de recherche.
// Les mots-clés et la discipline mènent à la recherche de la bibliothèque.
import { Link } from "react-router-dom";
import { ChevronDown, Library } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { catalogIsbn, catalogPublisher, catalogYear, cleanKeywords, deweyText, languageLabel, type CatalogFields } from "@/lib/catalog";

export interface CatalogNoticeProps extends CatalogFields {
  author: string | null;
  categoryLabel: string;
  category: string;
  created_at?: string | null;
  description?: string | null;
  publication_number?: string | null;
  page_count?: number | null;
}

export function CatalogNotice(p: CatalogNoticeProps) {
  const { t } = useLanguage();
  const keywords = cleanKeywords(p.keywords);
  const dewey = deweyText(p.dewey_class);
  const isbn = catalogIsbn(p);
  const year = catalogYear(p);
  const search = (q: string) => `/bibliotheque?q=${encodeURIComponent(q)}`;

  const rows: { label: string; value: React.ReactNode }[] = [];
  const add = (label: string, value: React.ReactNode | null | undefined | false) => {
    if (value !== null && value !== undefined && value !== false && value !== "") rows.push({ label, value });
  };
  add(t("notice.author"), p.author);
  add(t("notice.type"), p.categoryLabel);
  add(t("notice.year"), year);
  add(t("notice.language"), languageLabel(p.language));
  add(t("notice.publisher"), p.category === "livre" || p.publisher ? catalogPublisher(p) : null);
  add(t("notice.place"), p.publication_place);
  add(t("notice.institution"), p.institution && <Link className="hover:underline" to={search(p.institution)}>{p.institution}</Link>);
  add(t("notice.faculty"), p.faculty);
  add(t("notice.supervisor"), p.supervisor);
  add(t("notice.dewey"), dewey && p.dewey_class && <Link className="hover:underline" to={search(dewey.slice(4))}>{dewey}</Link>);
  add("ISBN", isbn);
  add(t("notice.pages"), p.page_count || null);
  add(t("notice.reference"), p.publication_number);
  add(
    t("notice.keywords"),
    keywords.length > 0 && (
      <span className="flex flex-wrap gap-1.5">
        {keywords.map((k) => (
          <Link
            key={k}
            to={search(k)}
            className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs hover:border-amber-500/60"
          >
            {k}
          </Link>
        ))}
      </span>
    ),
  );

  return (
    <details aria-labelledby="notice-title" className="group rounded-xl border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <h2 id="notice-title" className="font-serif text-lg font-semibold text-foreground flex items-center gap-2">
          <Library className="h-5 w-5 text-amber-600" /> {t("notice.title")}
        </h2>
        <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-amber-700 dark:text-amber-500">
          <span className="group-open:hidden">{t("notice.show")}</span>
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <dl className="grid grid-cols-1 sm:grid-cols-[minmax(9rem,auto)_1fr] gap-x-4 gap-y-1.5 text-sm px-5 pb-5">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="text-foreground break-words mb-1 sm:mb-0">{r.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
