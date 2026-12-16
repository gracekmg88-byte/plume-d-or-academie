-- Catalogage bibliographique des publications (notice de bibliothèque).
-- Champs facultatifs, saisis dans Admin → Modifier la publication → « Catalogage ».
-- Exposés sur les fiches publiques : balises Google Scholar (citation_*), Dublin Core (DC.*),
-- schema.org, et export de notice (BibTeX, RIS, Dublin Core XML). Le résumé reste dans `summary`.
-- Aucune fiche existante n'est modifiée, sauf la langue, qui prend la valeur par défaut « fr ».

alter table public.publications
  add column if not exists language text not null default 'fr',
  add column if not exists keywords text[] not null default '{}',
  add column if not exists dewey_class text,
  add column if not exists publication_year smallint,
  add column if not exists publisher text,
  add column if not exists publication_place text,
  add column if not exists isbn text,
  add column if not exists institution text,
  add column if not exists faculty text,
  add column if not exists supervisor text;

alter table public.publications
  drop constraint if exists publications_language_check,
  add constraint publications_language_check check (language ~ '^[a-z]{2,3}$'),
  drop constraint if exists publications_dewey_class_check,
  add constraint publications_dewey_class_check check (dewey_class is null or dewey_class ~ '^[0-9]{3}$'),
  drop constraint if exists publications_publication_year_check,
  add constraint publications_publication_year_check check (publication_year is null or publication_year between 1500 and 2100),
  drop constraint if exists publications_keywords_check,
  add constraint publications_keywords_check check (cardinality(keywords) <= 30);

comment on column public.publications.language is 'Langue du document, code ISO 639 (fr, en, ln, sw…)';
comment on column public.publications.keywords is 'Mots-clés / sujets (indexation matière)';
comment on column public.publications.dewey_class is 'Classification décimale de Dewey (division, 3 chiffres : 370 = Éducation)';
comment on column public.publications.publication_year is 'Année d''édition ou de soutenance (sinon : année de mise en ligne)';
comment on column public.publications.publisher is 'Éditeur (sinon : KMG Bibliothèque)';
comment on column public.publications.publication_place is 'Lieu d''édition ou de soutenance';
comment on column public.publications.isbn is 'ISBN (livres)';
comment on column public.publications.institution is 'Université ou établissement (mémoires, TFC, articles)';
comment on column public.publications.faculty is 'Faculté ou département';
comment on column public.publications.supervisor is 'Directeur ou encadreur (mémoires, TFC)';

-- Recherche par mot-clé et par discipline.
create index if not exists publications_keywords_idx on public.publications using gin (keywords);
create index if not exists publications_dewey_class_idx on public.publications (dewey_class);
