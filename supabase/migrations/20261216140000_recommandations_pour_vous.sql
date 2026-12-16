-- Recommandations « Pour vous » et « Vous aimerez aussi ».
--
-- Calcul entièrement en base, sans service extérieur :
--   1. goûts du lecteur : disciplines Dewey, mots-clés, auteurs et catégories des ouvrages
--      qu'il a lus (durée, progression, relectures) ou mis en favori, avec un oubli progressif
--      des lectures anciennes ;
--   2. lecteurs qui lui ressemblent : « ceux qui ont lu ceci ont aussi lu cela » ;
--   3. tendance : ouvrages lus par beaucoup de lecteurs ces 14 derniers jours ;
--   4. nouveauté ;
--   5. variété : une même discipline est pénalisée à chaque répétition ;
--   6. une légère part de hasard, stable pendant la journée (découverte).
-- Les fonctions ne renvoient que des identifiants d'ouvrages publiés : aucune donnée d'un autre
-- lecteur n'est exposée. Un lecteur peut désactiver la personnalisation dans son profil.

alter table public.user_profiles
  add column if not exists personalized_recommendations boolean not null default true;

comment on column public.user_profiles.personalized_recommendations is
  'Si faux : pas de recommandations fondées sur l''activité du lecteur (seulement tendance et nouveautés).';

-- Poids d'intérêt d'un lecteur pour chaque ouvrage (lectures + favoris), avec oubli à 90 jours.
create or replace function public.kmg_user_interest(p_user uuid)
returns table (publication_id uuid, weight double precision, finished boolean)
language sql
stable
security definer
set search_path = public
as $$
  with reads as (
    select rh.publication_id,
           count(*)                                         as opens,
           sum(greatest(coalesce(rh.reading_duration_seconds, 0), 0)) as secs,
           max(coalesce(rh.last_page_read, 0))              as last_page,
           max(coalesce(rh.started_at, rh.created_at))      as last_at
    from reading_history rh
    where rh.user_id = p_user
    group by rh.publication_id
  ),
  favs as (
    select f.publication_id, max(f.created_at) as fav_at
    from favorites f
    where f.user_id = p_user
    group by f.publication_id
  ),
  merged as (
    select coalesce(r.publication_id, f.publication_id) as publication_id,
           r.opens, r.secs, r.last_page, r.last_at, f.fav_at
    from reads r
    full join favs f on f.publication_id = r.publication_id
  )
  select m.publication_id,
         (
           case when m.opens is null then 0
                else 1
                   + least(ln(1 + m.opens), 1.5)                       -- relectures
                   + least(ln(1 + m.secs / 60.0), 3)                   -- temps passé
                   + case when p.page_count > 0 and m.last_page > 0
                          then 2 * least(m.last_page::double precision / p.page_count, 1)
                          else least(m.last_page, 20) / 20.0 end       -- progression
           end
           + case when m.fav_at is not null then 3 else 0 end
         )
         * exp(- greatest(extract(epoch from (now() - greatest(
               coalesce(m.last_at, '-infinity'::timestamptz),
               coalesce(m.fav_at, '-infinity'::timestamptz)))) / 86400.0, 0) / 90.0)
         as weight,
         (p.page_count > 0 and m.last_page >= 0.9 * p.page_count) as finished
  from merged m
  join publications p on p.id = m.publication_id and p.is_published
$$;

-- Caractéristiques de catalogage d'un ouvrage, normalisées pour la comparaison.
create or replace function public.kmg_pub_keywords(p_keywords text[])
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct lower(btrim(k))), '{}')
  from unnest(coalesce(p_keywords, '{}')) as k
  where btrim(k) <> ''
$$;

-- Tendance (14 jours) et popularité, communes aux deux fonctions.
create or replace function public.kmg_pub_trend()
returns table (publication_id uuid, trend double precision, fresh double precision, popular double precision)
language sql
stable
security definer
set search_path = public
as $$
  with recent as (
    select rh.publication_id, count(distinct rh.user_id) as readers
    from reading_history rh
    where coalesce(rh.started_at, rh.created_at) > now() - interval '14 days'
    group by rh.publication_id
  ),
  base as (
    select p.id,
           coalesce(r.readers, 0) as readers,
           coalesce(p.views_count, 0) as views,
           p.created_at
    from publications p
    left join recent r on r.publication_id = p.id
    where p.is_published
  )
  select b.id,
         ln(1 + b.readers) / nullif(max(ln(1 + b.readers)) over (), 0),
         exp(- greatest(extract(epoch from (now() - b.created_at)) / 86400.0, 0) / 60.0),
         ln(1 + b.views) / nullif(max(ln(1 + b.views)) over (), 0)
  from base b
$$;

-- « Pour vous » : ouvrages recommandés au lecteur connecté (ou tendance pour un visiteur).
create or replace function public.recommend_for_you(p_limit integer default 10)
returns table (publication_id uuid, score double precision, reason text)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 30);
  v_personal boolean := false;
begin
  if v_user is not null then
    select coalesce(up.personalized_recommendations, true) into v_personal
    from user_profiles up where up.user_id = v_user;
    v_personal := coalesce(v_personal, true)
      and exists (select 1 from kmg_user_interest(v_user));
  end if;

  if not v_personal then
    -- Visiteur, nouveau lecteur ou personnalisation désactivée : tendance, nouveautés, popularité.
    return query
    with t as (select * from kmg_pub_trend()),
    scored as (
      select p.id, p.dewey_class,
             0.45 * coalesce(t.trend, 0) + 0.25 * coalesce(t.fresh, 0)
             + 0.25 * coalesce(t.popular, 0)
             + 0.05 * ((abs(hashtext(p.id::text || current_date::text)) % 1000) / 1000.0) as s,
             case when coalesce(t.trend, 0) >= greatest(coalesce(t.fresh, 0), coalesce(t.popular, 0)) then 'tendance'
                  when coalesce(t.fresh, 0) >= coalesce(t.popular, 0) then 'nouveaute'
                  else 'populaire' end as why
      from publications p
      left join t on t.publication_id = p.id
      where p.is_published
        and (v_user is null or not exists (
          select 1 from reading_history rh where rh.user_id = v_user and rh.publication_id = p.id))
    ),
    diversified as (
      select s.*, row_number() over (partition by coalesce(s.dewey_class, s.id::text) order by s.s desc) as rk
      from scored s
    )
    select d.id, d.s * power(0.8, d.rk - 1), d.why
    from diversified d
    order by d.s * power(0.8, d.rk - 1) desc
    limit v_limit;
    return;
  end if;

  return query
  with mine as (
    select * from kmg_user_interest(v_user)
  ),
  mine_pubs as (
    select m.publication_id, m.weight, m.finished,
           p.dewey_class, left(p.dewey_class, 1) as dclass, p.category,
           lower(btrim(p.author)) as author_key, kmg_pub_keywords(p.keywords) as kws
    from mine m join publications p on p.id = m.publication_id
  ),
  -- Profil de goûts.
  pref_div as (select dewey_class as k, sum(weight) as w from mine_pubs where dewey_class is not null group by 1),
  pref_cls as (select dclass as k, sum(weight) as w from mine_pubs where dclass is not null group by 1),
  pref_cat as (select category::text as k, sum(weight) as w from mine_pubs group by 1),
  pref_aut as (select author_key as k, sum(weight) as w from mine_pubs where author_key <> '' group by 1),
  pref_kw  as (select kw as k, sum(weight) as w from mine_pubs, unnest(kws) as kw group by 1),
  mx as (
    select (select max(w) from pref_div) as div, (select max(w) from pref_cls) as cls,
           (select max(w) from pref_cat) as cat, (select max(w) from pref_aut) as aut,
           (select sum(w) from pref_kw) as kw
  ),
  -- Lecteurs qui ressemblent (ouvrages en commun), puis ce qu'ils ont lu.
  neighbours as (
    select rh.user_id,
           count(distinct rh.publication_id)::double precision
             / sqrt((select count(*) from mine)::double precision
                    * (select count(distinct r2.publication_id) from reading_history r2 where r2.user_id = rh.user_id)) as sim
    from reading_history rh
    join mine m on m.publication_id = rh.publication_id
    where rh.user_id <> v_user
    group by rh.user_id
  ),
  collab as (
    select rh.publication_id, sum(n.sim) as cf
    from neighbours n
    join (select distinct user_id, publication_id from reading_history) rh on rh.user_id = n.user_id
    group by rh.publication_id
  ),
  t as (select * from kmg_pub_trend()),
  cand as (
    select p.id, p.dewey_class, left(p.dewey_class, 1) as dclass, p.category::text as cat,
           lower(btrim(p.author)) as author_key, kmg_pub_keywords(p.keywords) as kws,
           mp.publication_id is not null as seen, coalesce(mp.finished, false) as finished
    from publications p
    left join mine_pubs mp on mp.publication_id = p.id
    where p.is_published
  ),
  scored as (
    select c.id, c.dewey_class, c.seen, c.finished,
           (  3 * coalesce((select w from pref_div where k = c.dewey_class) / nullif(mx.div, 0), 0)
            + 1 * coalesce((select w from pref_cls where k = c.dclass) / nullif(mx.cls, 0), 0)
            + 3 * coalesce((select sum(w) from pref_kw where k = any(c.kws)) / nullif(mx.kw, 0), 0)
            + 2 * coalesce((select w from pref_aut where k = c.author_key) / nullif(mx.aut, 0), 0)
            + 0.5 * coalesce((select w from pref_cat where k = c.cat) / nullif(mx.cat, 0), 0)
           ) / 9.5 as content,
           coalesce(cb.cf / nullif(max(cb.cf) over (), 0), 0) as cf,
           coalesce(t.trend, 0) as trend,
           coalesce(t.fresh, 0) as fresh,
           (abs(hashtext(v_user::text || c.id::text || current_date::text)) % 1000) / 1000.0 as jitter
    from cand c
    cross join mx
    left join collab cb on cb.publication_id = c.id
    left join t on t.publication_id = c.id
    where not c.finished
  ),
  final as (
    select s.id, s.dewey_class,
           (0.45 * s.content + 0.30 * s.cf + 0.12 * s.trend + 0.08 * s.fresh + 0.05 * s.jitter)
             * case when s.seen then 0.35 else 1 end as s,
           case when s.seen then 'reprendre'
                when 0.45 * s.content >= greatest(0.30 * s.cf, 0.12 * s.trend, 0.08 * s.fresh) then 'gouts'
                when 0.30 * s.cf >= greatest(0.12 * s.trend, 0.08 * s.fresh) then 'lecteurs'
                when 0.12 * s.trend >= 0.08 * s.fresh then 'tendance'
                else 'nouveaute' end as why
    from scored s
  ),
  diversified as (
    select f.*, row_number() over (partition by coalesce(f.dewey_class, f.id::text) order by f.s desc) as rk
    from final f
  )
  select d.id, d.s * power(0.8, d.rk - 1), d.why
  from diversified d
  order by d.s * power(0.8, d.rk - 1) desc
  limit v_limit;
end;
$$;

-- « Vous aimerez aussi » : ouvrages proches d'un ouvrage donné.
create or replace function public.similar_publications(p_id uuid, p_limit integer default 6)
returns table (publication_id uuid, score double precision)
language sql
stable
security definer
set search_path = public
as $$
  with src as (
    select p.id, p.dewey_class, left(p.dewey_class, 1) as dclass, p.category,
           lower(btrim(p.author)) as author_key, kmg_pub_keywords(p.keywords) as kws
    from publications p where p.id = p_id and p.is_published
  ),
  readers as (
    select distinct rh.user_id from reading_history rh where rh.publication_id = p_id
  ),
  coread as (
    select rh.publication_id, count(distinct rh.user_id)::double precision as n
    from reading_history rh join readers r on r.user_id = rh.user_id
    where rh.publication_id <> p_id
    group by rh.publication_id
  ),
  t as (select * from kmg_pub_trend()),
  scored as (
    select p.id,
           3 * (lower(btrim(p.author)) = s.author_key and s.author_key <> '')::int
           + 3 * (p.dewey_class is not null and p.dewey_class = s.dewey_class)::int
           + 1 * (p.dewey_class is not null and left(p.dewey_class, 1) = s.dclass)::int
           + 4 * coalesce(
               cardinality(array(select unnest(kmg_pub_keywords(p.keywords)) intersect select unnest(s.kws)))::double precision
               / nullif(cardinality(array(select unnest(kmg_pub_keywords(p.keywords)) union select unnest(s.kws))), 0), 0)
           + 0.5 * (p.category = s.category)::int
           + 3 * coalesce(c.n / nullif(max(c.n) over (), 0), 0)
           + 0.5 * coalesce(t.popular, 0)
           + 0.2 * ((abs(hashtext(p.id::text || p_id::text)) % 1000) / 1000.0) as sc
    from publications p
    cross join src s
    left join coread c on c.publication_id = p.id
    left join t on t.publication_id = p.id
    where p.is_published and p.id <> p_id
  )
  select id, sc from scored
  order by sc desc
  limit least(greatest(coalesce(p_limit, 6), 1), 24)
$$;

revoke all on function public.kmg_user_interest(uuid) from public, anon, authenticated;
revoke all on function public.kmg_pub_trend() from public, anon, authenticated;
grant execute on function public.recommend_for_you(integer) to anon, authenticated;
grant execute on function public.similar_publications(uuid, integer) to anon, authenticated;
