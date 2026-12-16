-- Aperçu gratuit des ouvrages réservés aux abonnés : les 10 premières pages.
--
-- Le PDF complet reste dans le bucket privé « premium-files » et n'est jamais envoyé à un non-abonné.
-- Un PDF séparé ne contenant que les premières pages est rangé dans le même bucket privé
-- (previews/<id publication>.pdf) ; get-reading-url le délivre (lien signé 1 h) quand la lecture
-- complète est refusée. Ouvrage court : l'aperçu se limite à la moitié de l'ouvrage.

alter table public.publications
  add column if not exists preview_file_path text,
  add column if not exists preview_pages smallint check (preview_pages is null or preview_pages between 1 and 50),
  add column if not exists preview_total_pages integer check (preview_total_pages is null or preview_total_pages > 0);

comment on column public.publications.preview_file_path is
  'Aperçu gratuit (premières pages) d''un ouvrage Premium, bucket privé premium-files.';

-- Nouvel ouvrage Premium ou fichier remplacé : l'aperçu est refait automatiquement.
create or replace function public.publication_preview_refresh()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.premium_file_path is not distinct from old.premium_file_path
     and new.access_level is not distinct from old.access_level
     and new.preview_file_path is not null then
    return new;  -- rien n'a changé
  end if;
  if new.access_level = 'premium' and new.premium_file_path is not null then
    begin
      perform private.call_edge_function('make-preview', jsonb_build_object('publication_id', new.id));
    exception when others then
      raise warning 'publication_preview_refresh : aperçu impossible (%)', sqlerrm;
    end;
  end if;
  return new;
end;
$$;
revoke execute on function public.publication_preview_refresh() from public, anon, authenticated;

drop trigger if exists publication_preview_refresh on public.publications;
create trigger publication_preview_refresh
  after insert or update of premium_file_path, access_level on public.publications
  for each row
  when (new.access_level = 'premium' and new.premium_file_path is not null)
  execute function public.publication_preview_refresh();
