-- Compteur de l'invitation à créer un compte (appli et site).
-- Aucune donnée personnelle : ni identifiant, ni adresse, ni livre lu. Seulement « affichée », « Google », etc.
create table if not exists public.signup_invite_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source text not null check (source in ('reading', 'favorite', 'note')),
  event text not null check (event in ('shown', 'google', 'email', 'later', 'created', 'login')),
  platform text not null check (platform in ('web', 'android', 'ios'))
);
create index if not exists signup_invite_events_created_idx on public.signup_invite_events (created_at);

alter table public.signup_invite_events enable row level security;
drop policy if exists "Visiteurs : comptent une invitation" on public.signup_invite_events;
create policy "Visiteurs : comptent une invitation" on public.signup_invite_events
  for insert to anon, authenticated with check (true);
-- Pas de lecture directe : l'administration passe par la fonction ci-dessous.
revoke all on public.signup_invite_events from anon, authenticated;
grant insert (source, event, platform) on public.signup_invite_events to anon, authenticated;

create or replace function public.admin_signup_stats(_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tz constant text := 'Africa/Lubumbashi';
  today date := (now() at time zone tz)::date;
  first_day date;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Réservé à l''administration' using errcode = '42501';
  end if;
  _days := least(greatest(coalesce(_days, 30), 1), 90);
  first_day := today - (_days - 1);
  return jsonb_build_object(
    'total', (select count(*) from auth.users),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', d::date, 'count', coalesce(c.n, 0)) order by d)
      from generate_series(first_day::timestamp, today::timestamp, interval '1 day') d
      left join (
        select (created_at at time zone tz)::date as day, count(*) as n from auth.users
        where created_at >= (first_day::timestamp at time zone tz) group by 1
      ) c on c.day = d::date
    ),
    'invites', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
        select source, event, count(*) as count from public.signup_invite_events
        where created_at >= (first_day::timestamp at time zone tz) group by 1, 2
      ) x
    )
  );
end;
$$;
revoke all on function public.admin_signup_stats(integer) from public, anon;
grant execute on function public.admin_signup_stats(integer) to authenticated;
