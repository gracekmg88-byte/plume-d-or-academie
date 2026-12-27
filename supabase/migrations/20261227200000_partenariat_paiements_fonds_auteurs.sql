-- Paiements des universités partenaires, inclus dans les revenus nets partagés avec les auteurs (40 %).
-- Même règle que les abonnements : une somme compte dans le mois où elle est reçue.
-- Un montant négatif est un remboursement à l'université. Un mois clôturé ne change plus.

create table if not exists public.partnership_payments (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.partnership_contracts (id) on delete restrict,
  amount numeric(12,2) not null check (amount <> 0),
  received_on date not null,
  method text not null default '' check (char_length(method) <= 80),
  reference text not null default '' check (char_length(reference) <= 160),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists partnership_payments_received_idx on public.partnership_payments (received_on);
create index if not exists partnership_payments_contract_idx on public.partnership_payments (contract_id);
alter table public.partnership_payments enable row level security;
drop policy if exists "Administration : lire les paiements des partenariats" on public.partnership_payments;
create policy "Administration : lire les paiements des partenariats" on public.partnership_payments
  for select to authenticated using (public.has_role(auth.uid(), 'admin'::public.app_role));
revoke all on public.partnership_payments from anon, authenticated;
grant select on public.partnership_payments to authenticated;
-- Écriture : uniquement par les fonctions ci-dessous.

-- Refuse un mois déjà clôturé. Même verrou que admin_calculate_month : pas d'ajout pendant une clôture.
create or replace function public.partnership_check_open_month(_day date)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  p date := date_trunc('month', _day)::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('royalties:' || p::text, 0));
  if exists (select 1 from public.monthly_revenue_pools where period = p and status = 'closed') then
    raise exception 'Le mois % est clôturé pour les auteurs : ses paiements ne peuvent plus changer.', to_char(p, 'MM/YYYY');
  end if;
end;
$$;

create or replace function public.admin_partnership_payment_add(
  _contract uuid, _amount numeric, _received_on date, _method text default '', _reference text default '')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  c public.partnership_contracts;
  total numeric;
  new_id uuid;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Réservé aux administrateurs' using errcode = '42501';
  end if;
  select * into c from public.partnership_contracts where id = _contract for update;
  if c.id is null or c.status not in ('signed', 'terminated') then
    raise exception 'Le contrat doit être signé avant d''enregistrer un paiement.';
  end if;
  if _amount is null or round(_amount, 2) = 0 then raise exception 'Montant invalide.'; end if;
  if _received_on is null or _received_on > (now() at time zone 'Africa/Lubumbashi')::date or _received_on < date '2026-01-01' then
    raise exception 'Date de paiement invalide.';
  end if;
  select coalesce(sum(amount), 0) + round(_amount, 2) into total from public.partnership_payments where contract_id = c.id;
  if total < 0 then raise exception 'Le remboursement dépasse les sommes reçues.'; end if;
  if _amount > 0 and total > (c.terms ->> 'amount')::numeric then
    raise exception 'Le total reçu (% USD) dépasserait le prix du contrat (% USD).', total, c.terms ->> 'amount';
  end if;
  perform public.partnership_check_open_month(_received_on);
  insert into public.partnership_payments (contract_id, amount, received_on, method, reference, created_by)
  values (c.id, round(_amount, 2), _received_on, coalesce(btrim(_method), ''), coalesce(btrim(_reference), ''), auth.uid())
  returning id into new_id;
  insert into public.audit_log (user_id, action, table_name, record_id, new_value)
  values (auth.uid(), 'admin_partnership_payment_add', 'partnership_payments', new_id, c.reference || ' : ' || round(_amount, 2) || ' USD, ' || _received_on);
  return new_id;
end;
$$;

create or replace function public.admin_partnership_payment_remove(_payment uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  pay public.partnership_payments;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Réservé aux administrateurs' using errcode = '42501';
  end if;
  select * into pay from public.partnership_payments where id = _payment;
  if pay.id is null then raise exception 'Paiement introuvable.'; end if;
  perform 1 from public.partnership_contracts where id = pay.contract_id for update;
  perform public.partnership_check_open_month(pay.received_on);
  delete from public.partnership_payments where id = pay.id;
  if (select coalesce(sum(amount), 0) from public.partnership_payments where contract_id = pay.contract_id) < 0 then
    raise exception 'Supprimez d''abord le remboursement lié à ce contrat.';
  end if;
  insert into public.audit_log (user_id, action, table_name, record_id, old_value)
  values (auth.uid(), 'admin_partnership_payment_remove', 'partnership_payments', pay.id, pay.amount || ' USD, ' || pay.received_on);
end;
$$;

revoke all on function public.partnership_check_open_month(date) from public, anon, authenticated;
revoke all on function public.admin_partnership_payment_add(uuid, numeric, date, text, text) from public, anon;
revoke all on function public.admin_partnership_payment_remove(uuid) from public, anon;
grant execute on function public.admin_partnership_payment_add(uuid, numeric, date, text, text) to authenticated;
grant execute on function public.admin_partnership_payment_remove(uuid) to authenticated;

-- Calcul mensuel : identique à la version précédente, avec les partenariats en plus.
CREATE OR REPLACE FUNCTION public.kmg_month_revenue(_period date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t0 timestamptz := (_period::timestamp AT TIME ZONE 'Africa/Lubumbashi');
  t1 timestamptz := ((_period + interval '1 month')::timestamp AT TIME ZONE 'Africa/Lubumbashi');
  by_provider jsonb;
  gross numeric := 0;
  fees numeric := 0;
  refunds numeric := 0;
  rate numeric;
  uni record;
  r record;
BEGIN
  by_provider := '{}'::jsonb;
  FOR r IN
    SELECT p.payment_provider AS provider, count(*) AS n, coalesce(sum(p.amount), 0) AS amount
      FROM public.payments p
     WHERE p.status = 'succeeded' AND p.confirmed_at >= t0 AND p.confirmed_at < t1
       AND coalesce(p.currency, 'USD') = 'USD'
     GROUP BY 1
  LOOP
    rate := CASE r.provider
      WHEN 'google_play' THEN public.kmg_setting_num('fee_rate_google_play', 0.15)
      WHEN 'app_store'   THEN public.kmg_setting_num('fee_rate_app_store', 0.15)
      WHEN 'opt_gateway' THEN public.kmg_setting_num('fee_rate_opt_gateway', 0)
      ELSE 0 END;
    gross := gross + r.amount;
    fees := fees + round(r.amount * rate, 2);
    by_provider := by_provider || jsonb_build_object(r.provider, jsonb_build_object(
      'payments', r.n, 'gross', r.amount, 'fee_rate', rate, 'fees', round(r.amount * rate, 2)));
  END LOOP;

  -- Remboursements enregistrés ce mois-ci sur des paiements encaissés AVANT ce mois.
  SELECT coalesce(sum(round(p.amount * (1 - CASE p.payment_provider
           WHEN 'google_play' THEN public.kmg_setting_num('fee_rate_google_play', 0.15)
           WHEN 'app_store'   THEN public.kmg_setting_num('fee_rate_app_store', 0.15)
           WHEN 'opt_gateway' THEN public.kmg_setting_num('fee_rate_opt_gateway', 0)
           ELSE 0 END), 2)), 0)
    INTO refunds
    FROM public.payments p
   WHERE p.status = 'refunded' AND p.updated_at >= t0 AND p.updated_at < t1 AND p.confirmed_at < t0
     AND coalesce(p.currency, 'USD') = 'USD';

  -- Partenariats universitaires : sommes reçues (et remboursées) pendant le mois, sans commission de canal.
  SELECT count(*) FILTER (WHERE pp.amount > 0) AS n,
         coalesce(sum(pp.amount) FILTER (WHERE pp.amount > 0), 0) AS received,
         coalesce(-sum(pp.amount) FILTER (WHERE pp.amount < 0), 0) AS refunded
    INTO uni
    FROM public.partnership_payments pp
   WHERE pp.received_on >= _period AND pp.received_on < (_period + interval '1 month')::date;
  IF uni.n > 0 THEN
    gross := gross + uni.received;
    by_provider := by_provider || jsonb_build_object('partenariat', jsonb_build_object(
      'payments', uni.n, 'gross', uni.received, 'fee_rate', 0, 'fees', 0));
  END IF;
  refunds := refunds + uni.refunded;

  RETURN jsonb_build_object('gross', gross, 'fees', fees, 'refunds', refunds,
    'net', greatest(gross - fees - refunds, 0), 'by_provider', by_provider);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.kmg_month_revenue(date) FROM PUBLIC, anon, authenticated;
