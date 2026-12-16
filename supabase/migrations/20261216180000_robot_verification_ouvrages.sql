-- Robot de vérification des ouvrages soumis (Espace Auteur).
--
-- La fonction « review-submission » analyse le PDF, la couverture et la fiche, compare le texte aux
-- ouvrages déjà publiés (empreintes) et demande l'avis de l'IA. Elle enregistre ici son rapport.
-- Le robot conseille : il ne publie, ne refuse et ne modifie jamais un ouvrage. La décision reste
-- à l'administration.

create table if not exists public.submission_reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.author_submissions(id) on delete cascade,
  version integer not null,
  pdf_path text,
  pdf_sha256 text,
  trigger text not null check (trigger in ('author', 'submit', 'admin')),
  verdict text not null check (verdict in ('ok', 'warning', 'blocking')),
  score smallint not null check (score between 0 and 100),
  real_page_count integer,
  text_chars integer,
  checks jsonb not null default '[]',
  ai jsonb,
  suggestions jsonb,
  similar_works jsonb not null default '[]',
  requested_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists submission_reviews_submission_idx
  on public.submission_reviews (submission_id, created_at desc);
create index if not exists submission_reviews_sha_idx on public.submission_reviews (pdf_sha256);

alter table public.submission_reviews enable row level security;

drop policy if exists "Auteur : lit les rapports de ses ouvrages" on public.submission_reviews;
create policy "Auteur : lit les rapports de ses ouvrages" on public.submission_reviews
  for select to authenticated
  using (exists (
    select 1 from public.author_submissions s
    where s.id = submission_reviews.submission_id and s.user_id = auth.uid()
  ));

drop policy if exists "Admin : lit tous les rapports" on public.submission_reviews;
create policy "Admin : lit tous les rapports" on public.submission_reviews
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));
-- Aucune écriture côté client : seule la fonction serveur (clé de service) enregistre un rapport.

-- Empreintes des textes (suites de mots hachées) pour repérer les passages copiés.
create table if not exists public.text_fingerprints (
  source_type text not null check (source_type in ('publication', 'submission')),
  source_id uuid not null,
  owner_user_id uuid,
  hashes bigint[] not null,
  word_count integer,
  updated_at timestamptz not null default now(),
  primary key (source_type, source_id)
);
alter table public.text_fingerprints enable row level security;
-- Aucune politique : table réservée au serveur.

-- Ouvrages dont le texte recouvre celui qui est vérifié (part des empreintes retrouvées).
create or replace function public.kmg_fingerprint_matches(
  p_hashes bigint[], p_exclude_submission uuid, p_exclude_user uuid, p_exclude_publication uuid default null,
  p_min double precision default 0.05)
returns table (source_type text, source_id uuid, title text, shared integer, containment double precision)
language sql
stable
security definer
set search_path = public
as $$
  with q as (select distinct h from unnest(p_hashes) as h),
  total as (select greatest(count(*), 1)::double precision as n from q),
  hits as (
    select f.source_type, f.source_id, count(*)::integer as shared
    from public.text_fingerprints f
    cross join lateral unnest(f.hashes) as fh
    join q on q.h = fh
    -- « is not distinct from » : un paramètre vide (null) n'exclut rien.
    where not (f.source_type = 'submission' and f.source_id is not distinct from p_exclude_submission)
      and not (f.source_type = 'submission' and p_exclude_user is not null
               and f.owner_user_id is not distinct from p_exclude_user)
      and not (f.source_type = 'publication' and f.source_id is not distinct from p_exclude_publication)
    group by 1, 2
  )
  select h.source_type, h.source_id,
         coalesce(p.title, s.title) as title,
         h.shared, h.shared / total.n
  from hits h
  cross join total
  left join public.publications p on h.source_type = 'publication' and p.id = h.source_id
  left join public.author_submissions s on h.source_type = 'submission' and s.id = h.source_id
  where h.shared / total.n >= p_min
  order by h.shared desc
  limit 10
$$;

revoke all on function public.kmg_fingerprint_matches(bigint[], uuid, uuid, uuid, double precision) from public, anon, authenticated;
grant execute on function public.kmg_fingerprint_matches(bigint[], uuid, uuid, uuid, double precision) to service_role;
