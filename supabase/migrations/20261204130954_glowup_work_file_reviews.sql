-- Un riscontro senza file riguarda l'intero lavoro. I riscontri esistenti conservano questo significato.
alter table glowup.feedback
  add column file_path text,
  add column reviewed_from_project uuid;
create unique index feedback_one_per_file
  on glowup.feedback(version_id, file_path) where file_path is not null;

create or replace function glowup_private.prepare_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  version glowup.work_versions%rowtype;
  work glowup.works%rowtype;
  caller uuid := (select auth.uid());
  pin jsonb;
begin
  select * into version from glowup.work_versions where id = new.version_id;
  if version.id is null or (caller is not null and version.company_id is distinct from glowup_private.client_company_active()) then
    raise exception 'Versione non disponibile';
  end if;
  select * into work from glowup.works where id = version.work_id for update;
  select * into version from glowup.work_versions where id = new.version_id;
  if version.sent_at is null or work.id is null then raise exception 'Versione non disponibile'; end if;
  if exists (select 1 from glowup.work_versions v where v.work_id = work.id and v.sent_at is not null and v.number > version.number) then
    raise exception 'Si può rispondere solo all’ultima versione';
  end if;
  if work.status not in ('da_approvare', 'in_modifica') or exists (
    select 1 from glowup.feedback f where f.version_id = version.id and f.file_path is null
  ) then raise exception 'La revisione di questa versione è conclusa'; end if;
  if new.reviewed_from_project is not null and (new.reviewed_from_project is distinct from work.project_id or new.file_path is not null) then
    raise exception 'Il lavoro non appartiene alla revisione del progetto';
  end if;
  if new.file_path is not null and not coalesce(new.file_path = any(version.files), false) then
    raise exception 'Il file non appartiene a questa versione';
  end if;
  if new.outcome = 'modifiche' and coalesce(nullif(btrim(new.comment), ''), '') = '' and jsonb_array_length(new.pins) = 0 then
    raise exception 'Aggiungi una nota o un commento';
  end if;
  for pin in select value from jsonb_array_elements(new.pins) loop
    if not coalesce((pin->>'file') = any(version.files), false)
      or (new.file_path is not null and (pin->>'file') is distinct from new.file_path)
      or coalesce(nullif(btrim(pin->>'text'), ''), '') = ''
      or jsonb_typeof(pin->'x') is distinct from 'number'
      or jsonb_typeof(pin->'y') is distinct from 'number'
    then raise exception 'Nota sul file non valida'; end if;
    if (pin->>'x')::numeric not between 0 and 1 or (pin->>'y')::numeric not between 0 and 1 then
      raise exception 'Posizione della nota non valida';
    end if;
  end loop;
  new.work_id := version.work_id;
  new.company_id := version.company_id;
  if caller is not null then new.author_id := caller; end if;
  new.created_at := clock_timestamp();
  return new;
end $$;

create or replace function glowup_private.apply_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  work glowup.works%rowtype;
  next_status glowup.work_status;
begin
  if new.outcome = 'modifiche' then
    next_status := 'in_modifica';
  elsif new.file_path is null or not exists (
    select 1
    from glowup.work_versions v cross join lateral unnest(v.files) as asset(file_path)
    where v.id = new.version_id and not exists (
      select 1 from glowup.feedback f where f.version_id = new.version_id
        and f.file_path = asset.file_path and f.outcome = 'approvato'
    )
  ) then
    next_status := 'approvato';
  else
    return new;
  end if;

  update glowup.works set status = next_status,
    archived_at = case when next_status = 'approvato' then now() end
    where id = new.work_id and status is distinct from next_status
    returning * into work;
  if next_status = 'approvato' and lower(coalesce(work.kind, '')) = 'restituzione' then
    update glowup.projects set step = 'strategia' where id = work.project_id and step in ('ascolto', 'restituzione');
  end if;
  return new;
end $$;

create or replace function glowup_private.on_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w record; subject text;
begin
  select wk.title, coalesce(c.trade_name, c.legal_name) as name, wk.status into w
    from glowup.works wk join glowup.companies c on c.id = wk.company_id where wk.id = new.work_id;
  subject := case
    when new.file_path is null or w.status = 'approvato' then w.title
    else w.title || ' · ' || regexp_replace(regexp_replace(new.file_path, '^.*/', ''), '^[0-9a-f-]{36}-', '')
  end;
  perform glowup_private.notify(glowup_private.team_users(array['amministratore','operativo']::glowup.team_role[]),
    case when new.outcome = 'approvato' then 'lavoro_approvato' else 'modifiche_richieste' end,
    w.name || case when new.outcome = 'approvato' then ' ha approvato ' else ' chiede modifiche a ' end || subject,
    new.comment, '/lavori/' || new.work_id, false);
  return new;
end $$;

-- Usa le policy esistenti e la stessa riga di blocco della revisione.
create function glowup.publish_work_version(work_uuid uuid, version_uuid uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  work glowup.works%rowtype;
  version glowup.work_versions%rowtype;
begin
  if not glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]) then
    raise exception 'Invio riservato al team';
  end if;
  select * into work from glowup.works where id = work_uuid for update;
  select * into version from glowup.work_versions where id = version_uuid and work_id = work_uuid;
  if work.id is null or version.id is null or exists (
    select 1 from glowup.work_versions v where v.work_id = work_uuid and v.number > version.number
  ) then raise exception 'Versione non disponibile'; end if;
  if version.sent_at is not null then return; end if;
  if cardinality(version.files) = 0 then raise exception 'Aggiungi almeno un file prima dell’invio'; end if;
  if work.status = 'approvato' then raise exception 'Il lavoro è già approvato'; end if;
  update glowup.work_versions set sent_at = now() where id = version_uuid;
  update glowup.works set status = 'da_approvare', sent_at = coalesce(work.sent_at, now()) where id = work_uuid;
end $$;

revoke execute on function glowup.publish_work_version(uuid, uuid) from public, anon;
grant execute on function glowup.publish_work_version(uuid, uuid) to authenticated;

-- Le decisioni di progetto si applicano in un'unica transazione alle versioni selezionate.
create function glowup.review_project_works(
  project_uuid uuid, version_uuids uuid[], review_outcome glowup.feedback_outcome, review_comment text default null
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  selected record;
  client_company uuid := glowup_private.client_company_active();
  caller uuid := (select auth.uid());
  reviewed int := 0;
begin
  if caller is null or client_company is null or not exists (
    select 1 from glowup.projects p where p.id = project_uuid and p.company_id = client_company
  ) then raise exception 'Progetto non disponibile'; end if;
  if coalesce(cardinality(version_uuids), 0) = 0 then raise exception 'Seleziona almeno un lavoro'; end if;

  -- Ordine stabile per l'acquisizione dei blocchi quando due revisioni si sovrappongono.
  for selected in
    select v.id, w.id as work_id from glowup.work_versions v join glowup.works w on w.id = v.work_id
    where v.id = any(version_uuids) and w.project_id = project_uuid and w.company_id = client_company
    order by w.id, v.id
  loop
    insert into glowup.feedback (version_id, work_id, company_id, author_id, outcome, comment, reviewed_from_project)
    values (selected.id, selected.work_id, client_company, caller, review_outcome, nullif(btrim(review_comment), ''), project_uuid);
    reviewed := reviewed + 1;
  end loop;
  if reviewed <> cardinality(version_uuids) then raise exception 'Uno dei lavori non è più disponibile'; end if;
end $$;

revoke execute on function glowup.review_project_works(uuid, uuid[], glowup.feedback_outcome, text) from public, anon;
grant execute on function glowup.review_project_works(uuid, uuid[], glowup.feedback_outcome, text) to authenticated;

-- Serializza l'assegnazione della versione con la pubblicazione e con la revisione.
create or replace function glowup_private.prepare_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select w.company_id into new.company_id from glowup.works w where w.id = new.work_id for update;
  select coalesce(max(v.number), 0) + 1 into new.number from glowup.work_versions v where v.work_id = new.work_id;
  if (select auth.uid()) is not null then new.uploaded_by := (select auth.uid()); end if;
  return new;
end $$;

-- Il trigger sul lavoro avvisa quando cambia stato. Avvisa anche se arriva una nuova versione
-- mentre la precedente era ancora in attesa, senza ripetere l'avviso negli altri casi.
create function glowup_private.notify_replacement_version() returns trigger
language plpgsql security definer set search_path = '' as $$
declare work glowup.works%rowtype;
begin
  select * into work from glowup.works where id = new.work_id;
  if work.status = 'da_approvare' then
    perform glowup_private.notify(glowup_private.company_users(work.company_id), 'lavoro_da_approvare',
      'C''è una nuova versione da approvare: ' || work.title, null, '/lavori/' || work.id, true);
  end if;
  return new;
end $$;

create trigger notify_replacement_version after update of sent_at on glowup.work_versions
  for each row when (old.sent_at is null and new.sent_at is not null)
  execute function glowup_private.notify_replacement_version();
revoke execute on function glowup_private.notify_replacement_version() from public, anon, authenticated;
