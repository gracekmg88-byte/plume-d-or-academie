-- Comité d'encadrement scientifique et éditorial (articles scientifiques).
-- Les membres sont saisis dans l'administration ; pour chaque article certifié, l'administration
-- génère une attestation PDF qui liste les membres ayant encadré l'article.

create table if not exists public.editorial_committee_members (
  id uuid primary key default gen_random_uuid(),
  honorific text not null default '' check (char_length(honorific) <= 40),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  role text not null default 'Membre' check (char_length(btrim(role)) between 1 and 80),
  affiliation text not null default '' check (char_length(affiliation) <= 160),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.editorial_committee_members enable row level security;
drop policy if exists "Administration : comité" on public.editorial_committee_members;
create policy "Administration : comité" on public.editorial_committee_members
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));
revoke all on public.editorial_committee_members from anon;
grant select, insert, update, delete on public.editorial_committee_members to authenticated;

-- Une attestation par article. « members » garde les noms tels qu'imprimés (un membre modifié ou
-- retiré plus tard ne change pas une attestation déjà délivrée, sauf si on la régénère).
create table if not exists public.committee_attestations (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null unique references public.publications (id) on delete cascade,
  certificate_number text not null,
  members jsonb not null default '[]'::jsonb,
  pdf_path text not null,
  issued_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  issued_by uuid references auth.users (id) on delete set null
);
alter table public.committee_attestations enable row level security;
drop policy if exists "Administration : lire les attestations" on public.committee_attestations;
create policy "Administration : lire les attestations" on public.committee_attestations
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));
revoke all on public.committee_attestations from anon;
grant select on public.committee_attestations to authenticated;
-- Écriture : uniquement par la fonction generate-certificate (clé de service).

-- Fichiers PDF : espace PRIVÉ (téléchargement par lien temporaire signé, administration seulement).
insert into storage.buckets (id, name, public)
values ('committee-attestations', 'committee-attestations', false)
on conflict (id) do nothing;
