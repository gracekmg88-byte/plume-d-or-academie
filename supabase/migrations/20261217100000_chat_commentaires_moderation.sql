-- Chat communautaire et commentaires : corrections, anti-spam et modération.
--
-- 1. Le chat est lisible par les visiteurs (écrire reste réservé aux comptes connectés).
-- 2. Nom affiché imposé par le serveur (chat ET commentaires), jamais l'adresse e-mail.
-- 3. Longueur contrôlée par le serveur : 500 caractères (chat), 1000 (commentaires).
-- 4. Anti-spam : chat 1 message / 8 s et 20 / 10 min ; commentaires 1 / 30 s et 10 / heure
--    (administrateurs exemptés).
-- 5. Notifications du chat regroupées : seul le premier message après 30 min de calme prévient
--    les autres lecteurs (cloche + push).
-- 6. Signalements (content_reports) : un lecteur signale un message ou un commentaire, les
--    administrateurs sont prévenus ; le signalement est clos quand le contenu est supprimé.

-- ─── 1. Lecture du chat par les visiteurs ───────────────────────────────────────────────
drop policy if exists "Visitors can view chat messages" on public.chat_messages;
create policy "Visitors can view chat messages"
  on public.chat_messages for select to anon
  using (true);
grant select on public.chat_messages to anon;

-- ─── 2 à 4. Nom, longueur, anti-spam ────────────────────────────────────────────────────
alter table public.chat_messages drop constraint if exists chat_messages_content_length;
alter table public.chat_messages
  add constraint chat_messages_content_length check (char_length(btrim(content)) between 1 and 500);
alter table public.comments drop constraint if exists comments_content_length;
alter table public.comments
  add constraint comments_content_length check (char_length(btrim(content)) between 1 and 1000);

create or replace function public.enforce_chat_user_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  resolved_name text;
begin
  if auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  select nullif(btrim(full_name), '') into resolved_name
    from public.user_profiles where user_id = new.user_id;
  new.user_name := coalesce(resolved_name, 'Lecteur');
  new.content := btrim(new.content);
  new.created_at := now();

  if not public.has_role(new.user_id, 'admin'::public.app_role) then
    if exists (select 1 from public.chat_messages
               where user_id = new.user_id and created_at > now() - interval '8 seconds')
       or (select count(*) from public.chat_messages
           where user_id = new.user_id and created_at > now() - interval '10 minutes') >= 20 then
      raise exception 'Vous écrivez trop vite : patientez quelques secondes.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.enforce_comment_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  resolved_name text;
begin
  if auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  select nullif(btrim(full_name), '') into resolved_name
    from public.user_profiles where user_id = new.user_id;
  new.user_name := coalesce(resolved_name, 'Lecteur');
  new.content := btrim(new.content);
  new.created_at := now();

  if not public.has_role(new.user_id, 'admin'::public.app_role) then
    if exists (select 1 from public.comments
               where user_id = new.user_id and created_at > now() - interval '30 seconds')
       or (select count(*) from public.comments
           where user_id = new.user_id and created_at > now() - interval '1 hour') >= 10 then
      raise exception 'Vous écrivez trop vite : patientez quelques secondes.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_comment_author() from public, anon, authenticated;

drop trigger if exists enforce_comment_author_trigger on public.comments;
create trigger enforce_comment_author_trigger
  before insert on public.comments
  for each row execute function public.enforce_comment_author();

-- ─── 5. Notifications du chat regroupées ────────────────────────────────────────────────
create or replace function public.chat_was_quiet(_id uuid, _at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.chat_messages
    where id <> _id and created_at > _at - interval '30 minutes' and created_at <= _at
  );
$$;
revoke execute on function public.chat_was_quiet(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.notify_users_new_chat_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.chat_was_quiet(new.id, new.created_at) then
    return new;  -- conversation en cours : les lecteurs ont déjà été prévenus
  end if;
  insert into public.notifications (user_id, title, message, type, reference_id)
  select up.user_id, '💬 Nouveau message', new.user_name || ' : ' || left(new.content, 80), 'chat', null
  from public.user_profiles up
  where up.user_id <> new.user_id
    and not exists (
      select 1 from public.notification_preferences np
      where np.user_id = up.user_id and np.category = 'chat' and np.enabled = false
    );
  return new;
end;
$$;

create or replace function public.notify_chat_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.chat_was_quiet(new.id, new.created_at) then
    return new;
  end if;
  perform private.call_edge_function('send-chat-push', jsonb_build_object(
    'user_id', new.user_id,
    'user_name', new.user_name,
    'content', left(new.content, 100)
  ));
  return new;
end;
$$;

-- ─── 6. Signalements ────────────────────────────────────────────────────────────────────
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('chat', 'comment')),
  target_id uuid not null,
  publication_id uuid,
  reporter_id uuid not null,
  reason text check (reason is null or char_length(reason) <= 500),
  target_user_id uuid,
  target_user_name text,
  content_snapshot text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  unique (kind, target_id, reporter_id)
);
create index if not exists content_reports_status_idx on public.content_reports (status, created_at desc);

comment on table public.content_reports is
  'Signalements de messages du chat et de commentaires par les lecteurs (modération admin).';

alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon;
grant select, insert on public.content_reports to authenticated;
grant update, delete on public.content_reports to authenticated;

drop policy if exists "Lecteurs signalent" on public.content_reports;
create policy "Lecteurs signalent"
  on public.content_reports for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists "Lecteurs voient leurs signalements" on public.content_reports;
create policy "Lecteurs voient leurs signalements"
  on public.content_reports for select to authenticated
  using (reporter_id = auth.uid() or public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists "Admins traitent les signalements" on public.content_reports;
create policy "Admins traitent les signalements"
  on public.content_reports for update to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists "Admins suppriment les signalements" on public.content_reports;
create policy "Admins suppriment les signalements"
  on public.content_reports for delete to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Avant l'enregistrement : copie du contenu signalé (gardée même s'il est supprimé ensuite).
create or replace function public.content_report_fill()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid; _name text; _content text; _pub uuid;
begin
  new.reporter_id := coalesce(auth.uid(), new.reporter_id);
  new.status := 'open';
  new.resolved_at := null;
  new.resolved_by := null;
  new.created_at := now();
  new.reason := nullif(btrim(coalesce(new.reason, '')), '');
  if new.kind = 'chat' then
    select user_id, user_name, content into _uid, _name, _content
      from public.chat_messages where id = new.target_id;
  else
    select user_id, user_name, content, publication_id into _uid, _name, _content, _pub
      from public.comments where id = new.target_id;
  end if;
  if _uid is null then
    raise exception 'Contenu introuvable (déjà supprimé ?)' using errcode = 'P0001';
  end if;
  if _uid = new.reporter_id then
    raise exception 'Vous ne pouvez pas signaler votre propre message.' using errcode = 'P0001';
  end if;
  new.target_user_id := _uid;
  new.target_user_name := _name;
  new.content_snapshot := _content;
  new.publication_id := _pub;
  return new;
end;
$$;
revoke execute on function public.content_report_fill() from public, anon, authenticated;

drop trigger if exists content_report_fill_trigger on public.content_reports;
create trigger content_report_fill_trigger
  before insert on public.content_reports
  for each row execute function public.content_report_fill();

-- Après l'enregistrement : les administrateurs sont prévenus (cloche).
create or replace function public.content_report_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, title, message, type, reference_id)
  select ur.user_id,
         '🚩 Contenu signalé',
         (case when new.kind = 'chat' then 'Message du chat' else 'Commentaire' end)
           || ' de ' || coalesce(new.target_user_name, 'Lecteur') || ' : ' || left(coalesce(new.content_snapshot, ''), 80),
         'moderation',
         new.id
  from public.user_roles ur
  where ur.role = 'admin'::public.app_role;
  return new;
end;
$$;
revoke execute on function public.content_report_notify() from public, anon, authenticated;

drop trigger if exists content_report_notify_trigger on public.content_reports;
create trigger content_report_notify_trigger
  after insert on public.content_reports
  for each row execute function public.content_report_notify();

-- Contenu supprimé : ses signalements ouverts sont clos.
create or replace function public.content_report_close_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.content_reports
     set status = 'resolved', resolved_at = now(), resolved_by = auth.uid()
   where target_id = old.id and status = 'open'
     and kind = case when tg_table_name = 'chat_messages' then 'chat' else 'comment' end;
  return old;
end;
$$;
revoke execute on function public.content_report_close_on_delete() from public, anon, authenticated;

drop trigger if exists chat_report_close on public.chat_messages;
create trigger chat_report_close
  after delete on public.chat_messages
  for each row execute function public.content_report_close_on_delete();

drop trigger if exists comment_report_close on public.comments;
create trigger comment_report_close
  after delete on public.comments
  for each row execute function public.content_report_close_on_delete();
