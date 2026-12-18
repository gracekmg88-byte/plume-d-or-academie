-- Robot des profils d'auteurs : quand le dernier rapport dit « Lecture par l'IA indisponible »,
-- réenregistrer le profil relance le robot même si rien n'a changé.
-- La limite quotidienne par profil (fonction review-author-profile) reste appliquée.
create or replace function public.author_profile_robot()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _last_checks jsonb;
begin
  if new.status <> 'pending' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.pen_name, new.legal_name, new.biography, new.phone, new.country, new.city)
       is not distinct from (old.pen_name, old.legal_name, old.biography, old.phone, old.country, old.city)
     and old.status = 'pending' then
    select r.checks into _last_checks
      from public.author_profile_reviews r
     where r.author_profile_id = new.id
     order by r.created_at desc
     limit 1;
    if not coalesce(_last_checks @> '[{"id":"ai_unavailable"}]'::jsonb, false) then
      return new;  -- rien de nouveau à vérifier
    end if;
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
$function$;
