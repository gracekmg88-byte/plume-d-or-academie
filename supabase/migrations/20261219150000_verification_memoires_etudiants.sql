-- Vérification des mémoires étudiants (table submissions) avant approbation.
-- La fonction « review-student-submission » enregistre ici ses rapports. Elle conseille seulement :
-- elle ne publie, ne refuse et ne modifie jamais un dépôt. Rapports visibles par l'administration seule.
create table if not exists public.student_submission_reviews (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  pdf_sha256 text,
  verdict text not null check (verdict in ('ok', 'warning', 'blocking')),
  score smallint not null check (score between 0 and 100),
  real_page_count integer,
  checks jsonb not null default '[]',
  ai jsonb,
  similar_works jsonb not null default '[]',
  requested_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists student_submission_reviews_submission_idx
  on public.student_submission_reviews (submission_id, created_at desc);
create index if not exists student_submission_reviews_sha_idx
  on public.student_submission_reviews (pdf_sha256);

alter table public.student_submission_reviews enable row level security;
drop policy if exists "Admin : lit les rapports des mémoires" on public.student_submission_reviews;
create policy "Admin : lit les rapports des mémoires" on public.student_submission_reviews
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));
-- Aucune écriture côté client : seule la fonction serveur (clé de service) enregistre un rapport.
revoke all on public.student_submission_reviews from anon;
revoke insert, update, delete, truncate on public.student_submission_reviews from authenticated;
grant select on public.student_submission_reviews to authenticated;
grant all on public.student_submission_reviews to service_role;
