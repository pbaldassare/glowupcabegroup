-- Gli operativi gestiscono l'anagrafica e i referenti, come gli amministratori.
alter policy ins on glowup.companies
  with check (glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]));
alter policy upd on glowup.companies
  using (glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]))
  with check (glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]));
alter policy ins on glowup.company_team
  with check (glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]));
alter policy del on glowup.company_team
  using (glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]));

-- Stati di consegna scritti soltanto dalla funzione server.
alter table glowup.profiles
  add column client_invite_attempt_at timestamptz,
  add column client_invite_sent_at timestamptz;

create function glowup_private.guard_client_invite_state() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    new.client_invite_attempt_at := old.client_invite_attempt_at;
    new.client_invite_sent_at := old.client_invite_sent_at;
  end if;
  return new;
end $$;

create trigger guard_client_invite_state before update on glowup.profiles
  for each row execute function glowup_private.guard_client_invite_state();
revoke execute on function glowup_private.guard_client_invite_state() from public, anon, authenticated;

-- L'attore resta leggibile anche dopo la rimozione del suo profilo.
alter table glowup.audit_log add column actor_label text;
revoke insert, update, delete, truncate on glowup.audit_log from public, anon, authenticated;
create index on glowup.audit_log (actor_id, id desc);
create index on glowup.audit_log (entity, id desc);

create function glowup.record_client_invite(
  account_id uuid, actor uuid, attempt_at timestamptz, outcome text, recipient text
) returns void language plpgsql security invoker set search_path = '' as $$
declare company uuid;
begin
  if outcome is null or outcome not in ('invite_sent', 'invite_link', 'invite_failed') then
    raise exception 'Esito invito non valido';
  end if;

  if outcome = 'invite_sent' then
    update glowup.profiles
      set client_invite_sent_at = now()
      where id = account_id and kind = 'cliente' and client_invite_attempt_at = attempt_at
      returning company_id into company;
  else
    select p.company_id into company from glowup.profiles p
      where p.id = account_id and p.kind = 'cliente' and p.client_invite_attempt_at = attempt_at;
  end if;
  if company is null then raise exception 'Tentativo invito non trovato'; end if;

  insert into glowup.audit_log (actor_id, actor_label, action, entity, entity_id, company_id, data)
  values (actor, (select coalesce(nullif(p.full_name, ''), p.email) from glowup.profiles p where p.id = actor),
    outcome, 'client_invites', account_id, company, jsonb_build_object('email', recipient));
end $$;

revoke execute on function glowup.record_client_invite(uuid, uuid, timestamptz, text, text) from public, anon, authenticated;
grant execute on function glowup.record_client_invite(uuid, uuid, timestamptz, text, text) to service_role;

create or replace function glowup_private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous jsonb;
  current_row jsonb;
  rec jsonb;
  excluded text[] := array['updated_at'];
  uid uuid := (select auth.uid());
  actor text;
  cid uuid;
  eid uuid;
begin
  if tg_table_name = 'profiles' then
    excluded := excluded || array['last_seen_at', 'client_invite_attempt_at', 'client_invite_sent_at', 'notification_prefs'];
  elsif tg_table_name = 'messages' then
    excluded := excluded || array['body'];
  elsif tg_table_name = 'questionnaires' then
    excluded := excluded || array['answers'];
  end if;

  if tg_op <> 'INSERT' then previous := to_jsonb(old) - excluded; end if;
  if tg_op <> 'DELETE' then current_row := to_jsonb(new) - excluded; end if;
  if tg_op = 'UPDATE' and previous = current_row then
    -- Registra le modifiche a campi omessi senza conservarne il contenuto.
    if tg_table_name in ('messages', 'questionnaires') and to_jsonb(old) <> to_jsonb(new) then
      current_row := current_row || jsonb_build_object('contenuto_modificato', true);
    else
      return new;
    end if;
  end if;

  rec := coalesce(current_row, previous);
  eid := coalesce(rec->>'id', rec->>'user_id', rec->>'team_user_id')::uuid;
  cid := case when tg_table_name = 'companies' then eid else (rec->>'company_id')::uuid end;
  if tg_table_name = 'messages' then
    select c.company_id into cid from glowup.conversations c where c.id = (rec->>'conversation_id')::uuid;
  end if;

  if uid is null and tg_table_name = 'profiles' and tg_op = 'INSERT' then
    select (u.raw_app_meta_data->>'glowup_invited_by')::uuid into uid from auth.users u where u.id = eid;
  elsif uid is null and tg_table_name = 'appointments' and tg_op = 'INSERT' then
    uid := (rec->>'created_by')::uuid;
  end if;
  select coalesce(nullif(p.full_name, ''), p.email) into actor from glowup.profiles p where p.id = uid;

  insert into glowup.audit_log (actor_id, actor_label, action, entity, entity_id, company_id, data)
  values (uid, actor, lower(tg_op), tg_table_name, eid, cid,
    case when tg_op = 'UPDATE' then jsonb_build_object('old', previous, 'new', current_row) else rec end);
  return coalesce(new, old);
end $$;

drop trigger audit on glowup.profiles;
create trigger audit after insert or update or delete on glowup.profiles
  for each row execute function glowup_private.audit();

do $$
declare t text;
begin
  foreach t in array array['company_team', 'availability', 'services', 'packages', 'questionnaires', 'shared_files', 'messages'] loop
    execute format('create trigger audit after insert or update or delete on glowup.%I
                    for each row execute function glowup_private.audit()', t);
  end loop;
end $$;

-- Il progetto Auth è condiviso: registra soltanto gli accessi con un profilo Gl0w-up.
create function glowup_private.audit_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into glowup.audit_log (actor_id, actor_label, action, entity, entity_id, company_id, data)
  select p.id, coalesce(nullif(p.full_name, ''), p.email), 'sign_in', 'auth', p.id, p.company_id,
         jsonb_build_object('kind', p.kind, 'team_role', p.team_role)
    from glowup.profiles p where p.id = new.id;
  return new;
end $$;

create trigger glowup_audit_login after update of last_sign_in_at on auth.users
  for each row when (new.last_sign_in_at is not null and old.last_sign_in_at is distinct from new.last_sign_in_at)
  execute function glowup_private.audit_login();

revoke execute on function glowup_private.audit_login() from public, anon, authenticated;
