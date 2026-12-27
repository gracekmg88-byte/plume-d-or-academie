-- Contrats de partenariat avec les universités (administration seulement).
-- « terms » contient toutes les informations imprimées ; le PDF est produit dans le navigateur.
-- Un contrat ne se modifie qu'à l'état de brouillon ; un contrat signé est figé (résiliation possible).

create sequence if not exists public.partnership_contract_ref_seq;
revoke all on sequence public.partnership_contract_ref_seq from public, anon, authenticated;

create table if not exists public.partnership_contracts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  status text not null default 'draft' check (status in ('draft', 'sent', 'signed', 'terminated')),
  terms jsonb not null check (
    jsonb_typeof(terms) = 'object'
    and char_length(btrim(coalesce(terms ->> 'institution_name', ''))) between 2 and 200
    and pg_column_size(terms) < 30000
  ),
  signed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.partnership_contract_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.reference := 'PART-' || to_char(now() at time zone 'Africa/Lubumbashi', 'YYYY') || '-'
                     || lpad(nextval('public.partnership_contract_ref_seq')::text, 4, '0');
    new.status := 'draft';
    new.signed_at := null;
    new.created_by := auth.uid();
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  new.reference := old.reference;
  new.created_at := old.created_at;
  new.signed_at := old.signed_at;
  new.updated_at := now();
  -- created_by peut passer à null lorsque le compte est supprimé.
  if new.created_by is not null then new.created_by := old.created_by; end if;

  if new.terms is distinct from old.terms and (old.status <> 'draft' or new.status <> 'draft') then
    raise exception 'Seul un brouillon peut être modifié.' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if not ((old.status = 'draft' and new.status = 'sent')
         or (old.status = 'sent' and new.status in ('draft', 'signed'))
         or (old.status = 'signed' and new.status = 'terminated')) then
      raise exception 'Changement d''état impossible pour ce contrat.' using errcode = '42501';
    end if;
    if new.status = 'signed' then new.signed_at := now(); end if;
  end if;
  return new;
end;
$$;
revoke all on function public.partnership_contract_guard() from public, anon, authenticated;

drop trigger if exists partnership_contract_guard on public.partnership_contracts;
create trigger partnership_contract_guard
  before insert or update on public.partnership_contracts
  for each row execute function public.partnership_contract_guard();

alter table public.partnership_contracts enable row level security;
drop policy if exists "Administration : lire les contrats" on public.partnership_contracts;
create policy "Administration : lire les contrats" on public.partnership_contracts
  for select to authenticated using (public.has_role(auth.uid(), 'admin'::public.app_role));
drop policy if exists "Administration : créer un contrat" on public.partnership_contracts;
create policy "Administration : créer un contrat" on public.partnership_contracts
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'::public.app_role));
drop policy if exists "Administration : modifier un contrat" on public.partnership_contracts;
create policy "Administration : modifier un contrat" on public.partnership_contracts
  for update to authenticated using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));
drop policy if exists "Administration : supprimer un brouillon" on public.partnership_contracts;
create policy "Administration : supprimer un brouillon" on public.partnership_contracts
  for delete to authenticated using (status = 'draft' and public.has_role(auth.uid(), 'admin'::public.app_role));

revoke all on public.partnership_contracts from anon, authenticated;
grant select, insert, update, delete on public.partnership_contracts to authenticated;
