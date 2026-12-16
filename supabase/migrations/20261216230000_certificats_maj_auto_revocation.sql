-- Certificats : mise à jour automatique après modification d'un document, et révocation.
--
-- 1. Quand un administrateur modifie le titre, l'auteur, la catégorie ou la date d'un document
--    certifié, la fiche du certificat est corrigée immédiatement (page de vérification à jour),
--    puis le PDF et le QR code sont régénérés en arrière-plan avec le même numéro de certificat.
-- 2. Un certificat peut être révoqué (motif, date, administrateur) : la vérification affiche alors
--    « Certificat révoqué » et il n'est plus considéré comme valide. Il peut être rétabli.
--    La suppression définitive se fait par la fonction serveur generate-certificate (administrateurs).

alter table public.certificates
  add column if not exists revoked_at timestamptz,
  add column if not exists revoked_by uuid references auth.users(id) on delete set null,
  add column if not exists revocation_reason text
    check (revocation_reason is null or length(revocation_reason) <= 500);

alter table public.certificates drop constraint if exists certificates_status_check;
alter table public.certificates
  add constraint certificates_status_check check (status in ('certified', 'revoked'));

-- Cohérence : un certificat révoqué a toujours une date de révocation ; un certificat valide n'en a pas.
create or replace function public.certificates_revocation_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'revoked' then
    new.revoked_at := coalesce(new.revoked_at, now());
    new.revoked_by := coalesce(new.revoked_by, auth.uid());
  else
    new.revoked_at := null;
    new.revoked_by := null;
    new.revocation_reason := null;
  end if;
  return new;
end;
$$;

drop trigger if exists certificates_revocation_guard on public.certificates;
create trigger certificates_revocation_guard
  before insert or update on public.certificates
  for each row execute function public.certificates_revocation_guard();

-- Mise à jour automatique du certificat quand le document change.
create or replace function public.publication_certificate_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _cert_id uuid;
begin
  update public.certificates
     set publication_title = new.title,
         publication_author = new.author,
         publication_category = new.category::text,
         publication_date = new.created_at
   where publication_id = new.id and status = 'certified'
  returning id into _cert_id;

  if _cert_id is not null and new.is_published then
    begin
      perform private.call_edge_function('generate-certificate', jsonb_build_object(
        'publication_id', new.id,
        'regenerate', true,
        'requested_by', auth.uid()));
    exception when others then
      raise warning 'publication_certificate_sync : régénération du PDF impossible (%)', sqlerrm;
    end;
  end if;
  return new;
end;
$$;
revoke execute on function public.publication_certificate_sync() from public, anon, authenticated;

drop trigger if exists publication_certificate_sync on public.publications;
create trigger publication_certificate_sync
  after update of title, author, category, created_at on public.publications
  for each row
  when (new.title is distinct from old.title
     or new.author is distinct from old.author
     or new.category is distinct from old.category
     or new.created_at is distinct from old.created_at)
  execute function public.publication_certificate_sync();
