-- Partenariats : ouverture des comptes Premium par liste.
-- • L'administration enregistre la liste (e-mail, nom) d'un contrat SIGNÉ, dans la limite des comptes inclus.
-- • Un compte déjà inscrit (adresse confirmée) devient Premium tout de suite, jusqu'à la fin du contrat.
-- • Les autres restent « en attente » : une tâche planifiée les active après leur inscription.
--   (Volontairement sans déclencheur sur auth.users : une erreur ici ne peut jamais bloquer une inscription.)
-- • Retrait d'une personne ou résiliation du contrat : seule la période du partenariat est révoquée ;
--   un abonnement payé par la personne elle-même n'est jamais touché.

create table if not exists public.partnership_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.partnership_contracts (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name text not null default '' check (char_length(full_name) <= 160),
  subscription_id uuid references public.subscriptions (id) on delete set null, -- null = en attente
  created_at timestamptz not null default now(),
  unique (contract_id, email)
);
create index if not exists partnership_beneficiaries_pending_idx on public.partnership_beneficiaries (email) where subscription_id is null;

alter table public.partnership_beneficiaries enable row level security;
drop policy if exists "Administration : lire les bénéficiaires" on public.partnership_beneficiaries;
create policy "Administration : lire les bénéficiaires" on public.partnership_beneficiaries
  for select to authenticated using (public.has_role(auth.uid(), 'admin'::public.app_role));
revoke all on public.partnership_beneficiaries from anon, authenticated;
grant select on public.partnership_beneficiaries to authenticated;
-- Écriture : uniquement par les fonctions ci-dessous.

-- Début et fin d'un contrat (date de signature si la date de début est restée vide).
create or replace function public.partnership_period(_c public.partnership_contracts, out starts timestamptz, out ends timestamptz)
language plpgsql stable set search_path = public
as $$
declare
  d date;
begin
  d := case when _c.terms ->> 'start_date' ~ '^\d{4}-\d{2}-\d{2}$' then (_c.terms ->> 'start_date')::date
            else (_c.signed_at at time zone 'Africa/Lubumbashi')::date end;
  starts := d::timestamp at time zone 'Africa/Lubumbashi';
  ends := (d + make_interval(months => (_c.terms ->> 'duration_months')::int)) at time zone 'Africa/Lubumbashi';
end;
$$;

-- Active les personnes en attente dont le compte existe et dont l'adresse est confirmée.
create or replace function public.partnership_activate_pending(_contract uuid default null)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  c public.partnership_contracts;
  p record;
  b record;
  sub_id uuid;
  n integer := 0;
begin
  for c in select * from public.partnership_contracts
            where status = 'signed' and (_contract is null or id = _contract)
  loop
    begin
      select * into p from public.partnership_period(c);
      if p.ends is null or p.ends <= now() then continue; end if;
      for b in select pb.id, u.id as uid
                 from public.partnership_beneficiaries pb
                 join auth.users u on lower(u.email) = pb.email and u.email_confirmed_at is not null
                where pb.contract_id = c.id and pb.subscription_id is null
                  for update of pb skip locked
      loop
        insert into public.subscriptions (user_id, payment_provider, provider_reference, status, started_at, expires_at, note, created_by)
        values (b.uid, 'admin', 'partenariat-' || b.id, 'active', greatest(now(), p.starts), p.ends,
                left('Partenariat ' || c.reference || ' — ' || (c.terms ->> 'institution_name'), 500), auth.uid())
        returning id into sub_id;
        update public.partnership_beneficiaries set subscription_id = sub_id where id = b.id;
        perform public.refresh_premium_status(b.uid);
        n := n + 1;
      end loop;
    exception when others then
      -- Un contrat en erreur ne bloque pas les autres dans la tâche planifiée.
      if _contract is not null then raise; end if;
      raise warning 'partenariat % : %', c.reference, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

-- Ajoute une liste [{email, name}] : tout est enregistré, ou rien.
create or replace function public.admin_partnership_add(_contract uuid, _people jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c public.partnership_contracts;
  p record;
  quota integer;
  used integer;
  added integer;
  activated integer;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Réservé aux administrateurs' using errcode = '42501';
  end if;
  if jsonb_typeof(_people) is distinct from 'array' or jsonb_array_length(_people) not between 1 and 5000 then
    raise exception 'Liste vide ou trop longue (5 000 personnes au maximum).';
  end if;
  select * into c from public.partnership_contracts where id = _contract for update;
  if c.id is null or c.status <> 'signed' then
    raise exception 'Le contrat doit être signé avant d''ouvrir les comptes Premium.';
  end if;
  select * into p from public.partnership_period(c);
  if p.ends is null or p.ends <= now() then raise exception 'Ce contrat est terminé.'; end if;

  insert into public.partnership_beneficiaries (contract_id, email, full_name)
  select distinct on (e) c.id, e, left(coalesce(btrim(x ->> 'name'), ''), 160)
    from jsonb_array_elements(_people) x, lateral (select lower(btrim(x ->> 'email')) as e) l
   order by e
  on conflict (contract_id, email) do nothing;
  get diagnostics added = row_count;

  quota := coalesce((c.terms ->> 'accounts')::int, 0);
  select count(*) into used from public.partnership_beneficiaries where contract_id = c.id;
  if used > quota then
    raise exception 'Le contrat inclut % comptes, mais la liste en demanderait %. Aucun compte n''a été ajouté.', quota, used;
  end if;

  activated := public.partnership_activate_pending(c.id);
  insert into public.audit_log (user_id, action, table_name, record_id, new_value)
  values (auth.uid(), 'admin_partnership_add', 'partnership_beneficiaries', c.id, added || ' ajouté(s), ' || activated || ' activé(s)');
  return jsonb_build_object('added', added, 'activated', activated);
end;
$$;

-- Retire une personne de la liste et met fin à son accès lié au partenariat.
create or replace function public.admin_partnership_remove(_beneficiary uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  b public.partnership_beneficiaries;
  uid uuid;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Réservé aux administrateurs' using errcode = '42501';
  end if;
  delete from public.partnership_beneficiaries where id = _beneficiary returning * into b;
  if b.id is null then raise exception 'Personne introuvable dans la liste.'; end if;
  update public.subscriptions set status = 'revoked', updated_at = now()
   where id = b.subscription_id and status = 'active' returning user_id into uid;
  if uid is not null then perform public.refresh_premium_status(uid); end if;
  insert into public.audit_log (user_id, action, table_name, record_id, new_value)
  values (auth.uid(), 'admin_partnership_remove', 'partnership_beneficiaries', b.contract_id, b.email);
end;
$$;

-- Résiliation : fin de tous les accès ouverts par ce contrat.
create or replace function public.partnership_contract_ended()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  r record;
begin
  for r in update public.subscriptions s set status = 'revoked', updated_at = now()
             from public.partnership_beneficiaries b
            where b.contract_id = new.id and s.id = b.subscription_id and s.status = 'active'
        returning s.user_id
  loop
    perform public.refresh_premium_status(r.user_id);
  end loop;
  return null;
end;
$$;
drop trigger if exists partnership_contract_ended on public.partnership_contracts;
create trigger partnership_contract_ended
  after update of status on public.partnership_contracts
  for each row when (new.status = 'terminated' and old.status <> 'terminated')
  execute function public.partnership_contract_ended();

revoke all on function public.partnership_period(public.partnership_contracts) from public, anon, authenticated;
revoke all on function public.partnership_activate_pending(uuid) from public, anon, authenticated;
revoke all on function public.partnership_contract_ended() from public, anon, authenticated;
revoke all on function public.admin_partnership_add(uuid, jsonb) from public, anon;
revoke all on function public.admin_partnership_remove(uuid) from public, anon;
grant execute on function public.admin_partnership_add(uuid, jsonb) to authenticated;
grant execute on function public.admin_partnership_remove(uuid) to authenticated;

-- Toutes les 5 minutes, comme « premium-expirations ».
select cron.schedule('partenariat-comptes', '*/5 * * * *', 'select public.partnership_activate_pending();');
