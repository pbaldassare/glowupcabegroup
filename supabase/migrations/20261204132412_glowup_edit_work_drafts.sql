-- Un solo salvataggio per i dati della bozza e la versione ancora da inviare.
create function glowup.save_work_draft(
  work_uuid uuid, expected_updated_at timestamptz, expected_version_uuid uuid,
  draft_title text, draft_kind text, draft_project_uuid uuid, draft_note text, draft_files text[]
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  work glowup.works%rowtype;
  version glowup.work_versions%rowtype;
  asset text;
begin
  if not glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]) then
    raise exception 'Modifica riservata al team';
  end if;
  -- Stesso blocco usato dall'invio: se vince l'invio, la versione è ormai immutabile.
  select * into work from glowup.works where id = work_uuid for update;
  if work.id is null or work.status = 'approvato' or work.updated_at is distinct from expected_updated_at then
    raise exception 'Il lavoro è cambiato. Aggiorna la scheda prima di riprovare';
  end if;
  select * into version from glowup.work_versions where work_id = work_uuid order by number desc limit 1 for update;
  if version.id is distinct from expected_version_uuid or version.sent_at is not null or (version.id is null and work.status <> 'bozza') then
    raise exception 'La versione non è più una bozza';
  end if;
  if draft_files is null or cardinality(draft_files) <> (select count(distinct path) from unnest(draft_files) as f(path)) then
    raise exception 'L’elenco dei file non è valido';
  end if;
  foreach asset in array draft_files loop
    if not coalesce(asset = any(version.files), false) and (
      not starts_with(asset, work.company_id::text || '/' || work.id::text || '/')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'glowup-lavori' and o.name = asset)
    ) then raise exception 'Uno dei file non appartiene a questo lavoro'; end if;
  end loop;

  if work.status = 'bozza' then
    if coalesce(btrim(draft_title), '') = '' then raise exception 'Inserisci il titolo'; end if;
    if draft_project_uuid is not null and not exists (
      select 1 from glowup.projects p where p.id = draft_project_uuid and p.company_id = work.company_id
    ) then raise exception 'Il progetto non appartiene a questo cliente'; end if;
    update glowup.works set title = btrim(draft_title), kind = nullif(btrim(draft_kind), ''),
      project_id = draft_project_uuid, client_note = nullif(btrim(draft_note), '')
      where id = work_uuid;
  else
    update glowup.works set updated_at = clock_timestamp() where id = work_uuid;
  end if;

  if version.id is null then
    insert into glowup.work_versions (work_id, company_id, number, files, team_note)
    values (work_uuid, work.company_id, 1, draft_files, nullif(btrim(draft_note), ''));
  else
    update glowup.work_versions set files = draft_files, team_note = nullif(btrim(draft_note), '') where id = version.id;
  end if;
end $$;

revoke execute on function glowup.save_work_draft(uuid, timestamptz, uuid, text, text, uuid, text, text[]) from public, anon;
grant execute on function glowup.save_work_draft(uuid, timestamptz, uuid, text, text, uuid, text, text[]) to authenticated;
