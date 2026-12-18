-- Notes & annotations, étape 1 : signets, garde-fous côté serveur, index.
-- Les notes restent strictement privées (chaque lecteur ne voit que les siennes).

-- 1. Type d'annotation : « note » (texte lié à une page) ou « bookmark » (signet sur une page).
alter table public.annotations
  add column if not exists kind text not null default 'note';

alter table public.annotations
  add constraint annotations_kind_check check (kind in ('note', 'bookmark')),
  add constraint annotations_content_length check (char_length(content) <= 5000),
  add constraint annotations_note_not_empty check (kind = 'bookmark' or length(btrim(content)) > 0),
  add constraint annotations_page_range check (page_number between 1 and 100000),
  add constraint annotations_color_format check (color ~ '^#[0-9A-Fa-f]{6}$');

-- 2. Un seul signet par page d'un ouvrage pour un lecteur.
create unique index if not exists annotations_one_bookmark_per_page
  on public.annotations (user_id, publication_id, page_number)
  where kind = 'bookmark';

-- 3. Lecture rapide des notes d'un lecteur (par ouvrage, et page « Mes notes »).
create index if not exists annotations_user_publication_idx
  on public.annotations (user_id, publication_id, page_number);

-- 4. Modification : la ligne modifiée doit rester au lecteur (with check explicite).
drop policy if exists "Users can update own annotations" on public.annotations;
create policy "Users can update own annotations" on public.annotations
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Date de modification tenue par le serveur.
drop trigger if exists annotations_set_updated_at on public.annotations;
create trigger annotations_set_updated_at
  before update on public.annotations
  for each row execute function public.update_updated_at_column();
