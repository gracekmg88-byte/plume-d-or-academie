// Index du catalogue : parcourir la bibliothèque comme dans une grande bibliothèque — par discipline
// (classification de Dewey), année, langue, établissement, mot-clé et auteur. Chaque entrée mène à
// la bibliothèque filtrée. Même contenu, sans JavaScript, pour les moteurs (src/seo/staticPages.ts).
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Building2, CalendarDays, Hash, Languages, Library, Loader2, Tags, Users } from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/seo/SEO";
import { usePublications } from "@/hooks/usePublications";
import { useLanguage } from "@/contexts/LanguageContext";
import { buildCatalogIndex, libraryUrl, type IndexablePublication, type IndexEntry } from "@/lib/catalog-index";
import { buildAuthorPath } from "@/lib/slug";
import { CATALOG_PAGE } from "@/seo/staticPages";

function Count({ n }: { n: number }) {
  return <span className="ml-1.5 rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums">{n}</span>;
}

function Section({ icon: Icon, title, children }: { icon: typeof Library; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 md:p-6">
      <h2 className="font-serif text-xl font-semibold text-foreground mb-4 flex items-center gap-2">
        <Icon className="h-5 w-5 text-amber-600" /> {title}
      </h2>
      {children}
    </section>
  );
}

function Chips({ items, href }: { items: IndexEntry[]; href: (e: IndexEntry) => string }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((e) => (
        <li key={e.key}>
          <Link
            to={href(e)}
            className="inline-flex items-center rounded-full border border-border px-3 py-1 text-sm hover:border-amber-500/60 hover:bg-amber-500/5"
          >
            {e.label}
            <Count n={e.count} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Catalogue() {
  const { t } = useLanguage();
  const { data, isLoading } = usePublications();
  const index = useMemo(() => buildCatalogIndex((data as unknown as IndexablePublication[] | undefined) ?? []), [data]);

  return (
    <Layout>
      <SEO title={CATALOG_PAGE.title} description={CATALOG_PAGE.description} path="/catalogue" />
      <div className="container py-10 md:py-14 space-y-6">
        <header className="max-w-3xl">
          <h1 className="font-serif text-3xl md:text-4xl font-bold text-foreground mb-3">{t("catalog.title")}</h1>
          <p className="text-muted-foreground leading-relaxed">{t("catalog.intro")}</p>
          {!isLoading && (
            <p className="mt-2 text-sm text-muted-foreground">
              {index.total} {t("catalog.works")} ·{" "}
              <Link to="/bibliotheque" className="text-amber-600 hover:underline">{t("catalog.all")}</Link>
            </p>
          )}
        </header>

        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : (
          <>
            <Section icon={Library} title={t("catalog.disciplines")}>
              {index.disciplines.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("catalog.noDiscipline")}</p>
              ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  {index.disciplines.map((g) => (
                    <div key={g.key}>
                      <h3 className="font-medium text-foreground">
                        <Link to={libraryUrl({ discipline: g.key })} className="hover:text-amber-600">{g.label}</Link>
                        <Count n={g.count} />
                      </h3>
                      <ul className="mt-1.5 space-y-1 border-l border-border pl-3 text-sm">
                        {g.divisions.map((d) => (
                          <li key={d.key}>
                            <Link to={libraryUrl({ discipline: d.key })} className="text-muted-foreground hover:text-foreground">{d.label}</Link>
                            <Count n={d.count} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
              {index.unclassified > 0 && index.disciplines.length > 0 && (
                <p className="mt-4 text-xs text-muted-foreground">{index.unclassified} {t("catalog.unclassified")}</p>
              )}
            </Section>

            <div className="grid gap-6 md:grid-cols-2">
              <Section icon={CalendarDays} title={t("catalog.years")}>
                <Chips items={index.years} href={(e) => libraryUrl({ annee: e.label })} />
              </Section>
              <Section icon={Languages} title={t("catalog.languages")}>
                <Chips items={index.languages} href={(e) => libraryUrl({ langue: e.key })} />
              </Section>
            </div>

            {index.institutions.length > 0 && (
              <Section icon={Building2} title={t("catalog.institutions")}>
                <Chips items={index.institutions} href={(e) => libraryUrl({ etablissement: e.label })} />
              </Section>
            )}

            {index.keywords.length > 0 && (
              <Section icon={Tags} title={t("catalog.keywords")}>
                <Chips items={index.keywords} href={(e) => libraryUrl({ q: e.label })} />
              </Section>
            )}

            <Section icon={Users} title={t("catalog.authors")}>
              <ul className="columns-1 sm:columns-2 lg:columns-3 gap-6 text-sm">
                {index.authors.map((a) => (
                  <li key={a.key} className="break-inside-avoid py-0.5">
                    <Link to={buildAuthorPath(a.label)} className="hover:text-amber-600">{a.label}</Link>
                    <Count n={a.count} />
                  </li>
                ))}
              </ul>
            </Section>

            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Hash className="h-3.5 w-3.5" /> {t("catalog.oai")}{" "}
              <a href="/oai?verb=Identify" className="underline">www.kmgbibliotheque.com/oai</a>
            </p>
          </>
        )}
      </div>
    </Layout>
  );
}
