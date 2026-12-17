-- Aperçu gratuit affiché dès le clic.
--
-- Les aperçus (10 premières pages, lisibles par tout le monde) passent dans un bucket PUBLIC
-- séparé, « previews » : l'adresse est connue dès que la fiche est chargée, le lecteur l'ouvre
-- sans attendre le serveur. Le PDF complet reste dans le bucket privé « premium-files ».
-- Les copies déjà rangées dans premium-files/previews/ ne sont pas supprimées.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('previews', 'previews', true, 52428800, array['application/pdf'])
on conflict (id) do update set public = true;

drop policy if exists "Admins gerent les apercus" on storage.objects;
create policy "Admins gerent les apercus"
  on storage.objects for all to authenticated
  using (bucket_id = 'previews' and public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (bucket_id = 'previews' and public.has_role(auth.uid(), 'admin'::public.app_role));

alter table public.publications
  add column if not exists preview_url text;

comment on column public.publications.preview_url is
  'Adresse publique de l''aperçu gratuit (premières pages) d''un ouvrage Premium, bucket public previews.';
