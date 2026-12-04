-- Questionari acquisiti fuori dall'app e archiviati come allegati interni.
create table glowup.questionnaire_uploads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references glowup.companies(id) on delete cascade,
  kind glowup.questionnaire_kind not null,
  title text not null check (char_length(btrim(title)) between 1 and 180),
  file_path text not null unique,
  file_name text not null,
  uploaded_by uuid references glowup.profiles(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now()
);

create index on glowup.questionnaire_uploads (company_id);
create index on glowup.questionnaire_uploads (uploaded_by);
alter table glowup.questionnaire_uploads enable row level security;

create policy sel on glowup.questionnaire_uploads for select to authenticated
  using (glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]));
create policy ins on glowup.questionnaire_uploads for insert to authenticated
  with check (
    glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[])
    and uploaded_by = (select auth.uid())
    and (storage.foldername(file_path))[1] = company_id::text
    and exists (
      select 1 from storage.objects o where o.bucket_id = 'glowup-questionari'
        and o.name = file_path and o.owner_id = (select auth.uid())::text
    )
  );

insert into storage.buckets (id, name, public, file_size_limit)
values ('glowup-questionari', 'glowup-questionari', false, 20971520);

create policy "glowup questionari lettura" on storage.objects for select to authenticated
  using (bucket_id = 'glowup-questionari'
    and glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[]));

create policy "glowup questionari caricamento" on storage.objects for insert to authenticated
  with check (bucket_id = 'glowup-questionari'
    and glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[])
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (select 1 from glowup.companies c where c.id::text = (storage.foldername(name))[1]));

-- Permette di rimuovere soltanto il file appena caricato se la scheda non si è salvata.
create policy "glowup questionari pulizia" on storage.objects for delete to authenticated
  using (bucket_id = 'glowup-questionari'
    and glowup_private.has_role(array['amministratore','operativo']::glowup.team_role[])
    and owner_id = (select auth.uid())::text
    and not exists (select 1 from glowup.questionnaire_uploads q where q.file_path = name));

create trigger audit after insert or update or delete on glowup.questionnaire_uploads
  for each row execute function glowup_private.audit();
