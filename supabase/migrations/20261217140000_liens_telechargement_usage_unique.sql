-- Liens de téléchargement à usage unique, créés par un administrateur.
--
-- Le lien partagé mène à la page /telecharger/<jeton> du site. L'ouverture de la page (aperçu
-- WhatsApp, Gmail…) ne consomme rien : c'est le bouton « Télécharger » qui appelle la fonction
-- download-once, laquelle marque le lien comme utilisé (une seule fois, de façon atomique) et
-- délivre un lien temporaire (2 min) vers le PDF. Un lien jamais utilisé expire après 7 jours.

create table if not exists public.download_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  publication_id uuid not null references public.publications(id) on delete cascade,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_user_agent text,
  revoked_at timestamptz,
  note text check (note is null or char_length(note) <= 200)
);
create index if not exists download_links_created_idx on public.download_links (created_at desc);

comment on table public.download_links is
  'Liens de téléchargement à usage unique créés par l''administration (page /telecharger/<token>).';

alter table public.download_links enable row level security;
revoke all on public.download_links from anon;
grant select, insert, update, delete on public.download_links to authenticated;

drop policy if exists "Admins gerent les liens de telechargement" on public.download_links;
create policy "Admins gerent les liens de telechargement"
  on public.download_links for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Informations affichées par la page publique, SANS consommer le lien.
create or replace function public.download_link_info(_token text)
returns table (status text, title text, author text, category text, expires_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when l.revoked_at is not null then 'revoked'
      when l.used_at is not null then 'used'
      when l.expires_at <= now() then 'expired'
      else 'ok'
    end,
    case when l.used_at is null and l.revoked_at is null and l.expires_at > now() then p.title end,
    case when l.used_at is null and l.revoked_at is null and l.expires_at > now() then p.author end,
    p.category::text,
    l.expires_at
  from public.download_links l
  join public.publications p on p.id = l.publication_id
  where l.token = _token;
$$;
revoke execute on function public.download_link_info(text) from public;
grant execute on function public.download_link_info(text) to anon, authenticated;
