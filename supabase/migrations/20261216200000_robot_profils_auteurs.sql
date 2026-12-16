-- Robot de vérification des profils Espace Auteur.
--
-- À chaque demande du statut d'auteur, puis à chaque modification d'un profil encore « en attente »,
-- la base appelle la fonction « review-author-profile ». Elle contrôle le nom complet, la biographie,
-- le téléphone, les doubles comptes et l'usurpation d'un auteur du catalogue, demande l'avis de l'IA
-- et enregistre un rapport ici.
-- Validation automatique : seulement si le réglage « author_auto_approve » vaut « true » (désactivé
-- par défaut) ET que le rapport est entièrement vert. Sinon, la décision reste à l'administration.

create table if not exists public.author_profile_reviews (
  id uuid primary key default gen_random_uuid(),
  author_profile_id uuid not null references public.author_profiles(id) on delete cascade,
  trigger text not null check (trigger in ('signup', 'update', 'author', 'admin')),
  verdict text not null check (verdict in ('ok', 'warning', 'blocking')),
  score smallint not null check (score between 0 and 100),
  checks jsonb not null default '[]',
  ai jsonb,
  auto_approved boolean not null default false,
  requested_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists author_profile_reviews_profile_idx
  on public.author_profile_reviews (author_profile_id, created_at desc);

alter table public.author_profile_reviews enable row level security;

drop policy if exists "Auteur : lit les rapports de son profil" on public.author_profile_reviews;
create policy "Auteur : lit les rapports de son profil" on public.author_profile_reviews
  for select to authenticated
  using (exists (
    select 1 from public.author_profiles p
    where p.id = author_profile_reviews.author_profile_id and p.user_id = auth.uid()
  ));

drop policy if exists "Admin : lit tous les rapports de profils" on public.author_profile_reviews;
create policy "Admin : lit tous les rapports de profils" on public.author_profile_reviews
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));
-- Aucune écriture côté client : seule la fonction serveur enregistre un rapport.

-- Réglage : validation automatique des profils entièrement verts (désactivée par défaut).
insert into public.site_settings (key, value, label, category)
values ('author_auto_approve', 'false',
        'Validation automatique par le robot des profils auteurs entièrement conformes', 'auteurs')
on conflict (key) do nothing;

-- Appel du robot : nouvelle demande, ou profil en attente modifié par l'auteur.
create or replace function public.author_profile_robot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> 'pending' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.pen_name, new.legal_name, new.biography, new.phone, new.country, new.city)
       is not distinct from (old.pen_name, old.legal_name, old.biography, old.phone, old.country, old.city)
     and old.status = 'pending' then
    return new;  -- rien de nouveau à vérifier
  end if;
  begin
    perform private.call_edge_function('review-author-profile', jsonb_build_object(
      'profile_id', new.id,
      'trigger', case when tg_op = 'INSERT' then 'signup' else 'update' end));
  exception when others then
    raise warning 'author_profile_robot : appel du robot impossible (%)', sqlerrm;
  end;
  return new;
end;
$$;
revoke execute on function public.author_profile_robot() from public, anon, authenticated;

drop trigger if exists author_profile_robot on public.author_profiles;
create trigger author_profile_robot
  after insert or update on public.author_profiles
  for each row execute function public.author_profile_robot();
