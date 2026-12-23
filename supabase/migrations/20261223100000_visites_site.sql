-- Visites du site (page « Visiteurs » de l'administration).
-- Une ligne par page vue. Visiteur anonyme = identifiant tiré au hasard et gardé sur son appareil
-- (aucune adresse IP, aucun service extérieur). Membre connecté : son compte est rattaché à la visite.
create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  visitor_id text not null check (char_length(visitor_id) between 8 and 64),
  session_id text not null check (char_length(session_id) between 8 and 64),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  path text not null check (char_length(path) between 1 and 300),
  referrer_host text check (char_length(referrer_host) <= 120),
  device text not null check (device in ('mobile', 'tablet', 'desktop')),
  platform text not null check (platform in ('web', 'android', 'ios')),
  country text check (country ~ '^[A-Z]{2}$')
);
create index if not exists site_visits_created_idx on public.site_visits (created_at);
create index if not exists site_visits_user_idx on public.site_visits (user_id, created_at) where user_id is not null;

alter table public.site_visits enable row level security;
drop policy if exists "Visiteurs : enregistrent leur visite" on public.site_visits;
create policy "Visiteurs : enregistrent leur visite" on public.site_visits
  for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());
-- Pas de lecture directe ; user_id est toujours celui de la session (valeur par défaut, non modifiable).
revoke all on public.site_visits from anon, authenticated;
grant insert (visitor_id, session_id, path, referrer_host, device, platform, country)
  on public.site_visits to anon, authenticated;

-- Statistiques pour l'administration (jours au fuseau de Lubumbashi/Kinshasa Est).
create or replace function public.admin_visitor_stats(_days integer default 30)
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
  since timestamptz;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Réservé à l''administration' using errcode = '42501';
  end if;
  _days := least(greatest(coalesce(_days, 30), 1), 90);
  first_day := today - (_days - 1);
  since := first_day::timestamp at time zone tz;
  return jsonb_build_object(
    'days', _days,
    'totals', (
      select jsonb_build_object(
        'visitors', count(distinct visitor_id),
        'views', count(*),
        'sessions', count(distinct session_id),
        'members', count(distinct user_id),
        'today_visitors', count(distinct visitor_id) filter (where (created_at at time zone tz)::date = today),
        'today_views', count(*) filter (where (created_at at time zone tz)::date = today)
      ) from public.site_visits where created_at >= since
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', d::date, 'visitors', coalesce(c.v, 0), 'views', coalesce(c.n, 0)) order by d)
      from generate_series(first_day::timestamp, today::timestamp, interval '1 day') d
      left join (
        select (created_at at time zone tz)::date as day, count(distinct visitor_id) as v, count(*) as n
        from public.site_visits where created_at >= since group by 1
      ) c on c.day = d::date
    ),
    'pages', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.views desc), '[]'::jsonb) from (
        select v.path, count(*) as views, count(distinct v.visitor_id) as visitors,
               (select p.title from public.publications p
                 where v.path ~ '^/(livre|memoire|tfc|article)/.+-[0-9a-f]{6}$'
                   and p.id::text like substring(v.path from '-([0-9a-f]{6})$') || '%'
                 limit 1) as title
        from public.site_visits v where v.created_at >= since
        group by v.path order by count(*) desc limit 20
      ) x
    ),
    'referrers', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.visitors desc), '[]'::jsonb) from (
        select coalesce(nullif(referrer_host, ''), 'direct') as source, count(distinct session_id) as visitors
        from public.site_visits where created_at >= since group by 1 order by 2 desc limit 12
      ) x
    ),
    'countries', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.visitors desc), '[]'::jsonb) from (
        select coalesce(country, '??') as country, count(distinct visitor_id) as visitors
        from public.site_visits where created_at >= since group by 1 order by 2 desc limit 12
      ) x
    ),
    'devices', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.visitors desc), '[]'::jsonb) from (
        select device, platform, count(distinct visitor_id) as visitors
        from public.site_visits where created_at >= since group by 1, 2
      ) x
    ),
    'members', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.last_visit desc), '[]'::jsonb) from (
        select v.user_id, max(v.created_at) as last_visit, count(*) as views,
               coalesce(nullif(up.full_name, ''), split_part(coalesce(up.email, u.email, ''), '@', 1)) as name,
               coalesce(up.email, u.email) as email
        from public.site_visits v
        left join public.user_profiles up on up.user_id = v.user_id
        left join auth.users u on u.id = v.user_id
        where v.created_at >= since and v.user_id is not null
        group by v.user_id, up.full_name, up.email, u.email
        order by max(v.created_at) desc limit 50
      ) x
    ),
    'recent', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
        select v.created_at, v.path, v.country, v.device, v.platform, v.referrer_host,
               left(v.visitor_id, 6) as visitor,
               (select p.title from public.publications p
                 where v.path ~ '^/(livre|memoire|tfc|article)/.+-[0-9a-f]{6}$'
                   and p.id::text like substring(v.path from '-([0-9a-f]{6})$') || '%'
                 limit 1) as title,
               coalesce(nullif(up.full_name, ''), split_part(coalesce(up.email, ''), '@', 1)) as member
        from public.site_visits v
        left join public.user_profiles up on up.user_id = v.user_id
        order by v.created_at desc limit 60
      ) x
    )
  );
end;
$$;
revoke all on function public.admin_visitor_stats(integer) from public, anon;
grant execute on function public.admin_visitor_stats(integer) to authenticated;

-- Les visites de plus de 13 mois ne servent plus : effacées par l'administration si besoin.
comment on table public.site_visits is 'Pages vues du site (anonymes sauf membres connectés). Conservation conseillée : 13 mois.';
