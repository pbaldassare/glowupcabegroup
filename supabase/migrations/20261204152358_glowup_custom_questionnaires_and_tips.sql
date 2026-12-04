create table glowup.questionnaire_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  questions jsonb not null,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table glowup.questionnaire_assignments (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references glowup.questionnaire_templates(id),
  template_revision integer not null,
  company_id uuid not null references glowup.companies(id) on delete cascade,
  title text not null,
  questions jsonb not null,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references glowup.profiles(id) on delete set null,
  answers jsonb,
  responded_at timestamptz,
  responded_by uuid references glowup.profiles(id) on delete set null,
  unique (template_id, template_revision, company_id)
);

create index on glowup.questionnaire_assignments (company_id, assigned_at desc);
alter table glowup.questionnaire_templates enable row level security;
alter table glowup.questionnaire_assignments enable row level security;

create policy sel on glowup.questionnaire_templates for select to authenticated using (glowup_private.is_admin());
create policy ins on glowup.questionnaire_templates for insert to authenticated with check (glowup_private.is_admin());
create policy upd on glowup.questionnaire_templates for update to authenticated
  using (glowup_private.is_admin()) with check (glowup_private.is_admin());

create policy sel on glowup.questionnaire_assignments for select to authenticated
  using (glowup_private.is_admin() or company_id = glowup_private.client_company());
create policy ins on glowup.questionnaire_assignments for insert to authenticated
  with check (glowup_private.is_admin());
create policy answer on glowup.questionnaire_assignments for update to authenticated
  using (company_id = glowup_private.client_company_active() and responded_at is null)
  with check (company_id = glowup_private.client_company_active() and responded_by = (select auth.uid()));
revoke update on glowup.questionnaire_assignments from authenticated;
grant update (answers) on glowup.questionnaire_assignments to authenticated;

create function glowup_private.prepare_questionnaire_template() returns trigger
language plpgsql set search_path = '' as $$
declare question jsonb;
begin
  if jsonb_typeof(new.questions) is distinct from 'array' then raise exception 'Le domande devono essere un elenco'; end if;
  if jsonb_array_length(new.questions) = 0 then raise exception 'Aggiungi almeno una domanda'; end if;
  for question in select value from jsonb_array_elements(new.questions) loop
    if jsonb_typeof(question) is distinct from 'object'
      or coalesce(question->>'id','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(question->'label') is distinct from 'string'
      or coalesce(btrim(question->>'label'),'') = ''
      or coalesce(question->>'type','') not in ('yes_no','select')
    then raise exception 'Una domanda non è valida'; end if;
    if question->>'type' = 'select' then
      if jsonb_typeof(question->'options') is distinct from 'array' then raise exception 'Aggiungi le opzioni della domanda'; end if;
      if jsonb_array_length(question->'options') < 2 or exists (
        select 1 from jsonb_array_elements(question->'options') item(value)
        where jsonb_typeof(item.value) <> 'string' or btrim(item.value#>>'{}') = ''
      ) or jsonb_array_length(question->'options') <> (select count(distinct lower(btrim(value))) from jsonb_array_elements_text(question->'options'))
      then raise exception 'Ogni tendina deve avere almeno due opzioni diverse'; end if;
    end if;
  end loop;
  if jsonb_array_length(new.questions) <> (select count(distinct value->>'id') from jsonb_array_elements(new.questions)) then
    raise exception 'Ci sono domande duplicate';
  end if;
  new.title := btrim(new.title);
  if tg_op = 'INSERT' then
    new.revision := 1;
  else
    new.revision := old.revision + (case when new.title is distinct from old.title or new.questions is distinct from old.questions then 1 else 0 end);
  end if;
  new.updated_at := now();
  return new;
end $$;

create function glowup_private.prepare_questionnaire_assignment() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare template glowup.questionnaire_templates%rowtype;
begin
  select * into template from glowup.questionnaire_templates where id = new.template_id for share;
  if template.id is null or template.revision is distinct from new.template_revision then
    raise exception 'Il modello è cambiato. Aggiorna la pagina e riprova';
  end if;
  if not exists (select 1 from glowup.companies c where c.id = new.company_id and c.status = 'attivo') then
    raise exception 'Seleziona un cliente attivo';
  end if;
  new.title := template.title;
  new.questions := template.questions;
  new.assigned_by := (select auth.uid());
  new.assigned_at := now();
  new.answers := null;
  new.responded_at := null;
  new.responded_by := null;
  return new;
end $$;

create function glowup_private.prepare_questionnaire_answer() returns trigger
language plpgsql set search_path = '' as $$
declare question jsonb; answer text;
begin
  if old.responded_at is not null then raise exception 'Il questionario è già stato inviato'; end if;
  if jsonb_typeof(new.answers) is distinct from 'object' then raise exception 'Inserisci le risposte'; end if;
  if (select count(*) from jsonb_object_keys(new.answers)) <> jsonb_array_length(old.questions) then
    raise exception 'Rispondi a tutte le domande';
  end if;
  for question in select value from jsonb_array_elements(old.questions) loop
    if jsonb_typeof(new.answers->(question->>'id')) is distinct from 'string' then raise exception 'Manca una risposta'; end if;
    answer := new.answers->>(question->>'id');
    if question->>'type' = 'yes_no' then
      if answer not in ('si','no') then raise exception 'Risposta non valida'; end if;
    elsif not ((question->'options') ? answer) then
      raise exception 'Risposta non valida';
    end if;
  end loop;
  new.responded_at := now();
  new.responded_by := (select auth.uid());
  return new;
end $$;

create function glowup_private.audit_questionnaire_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  insert into glowup.audit_log (actor_id, actor_label, action, entity, entity_id, company_id, data)
  values (actor, (select coalesce(nullif(p.full_name,''),p.email) from glowup.profiles p where p.id=actor),
    case when tg_op = 'INSERT' then 'questionnaire_assigned' else 'questionnaire_answered' end,
    'questionnaire_assignments', new.id, new.company_id, jsonb_build_object('title',new.title,'revision',new.template_revision));
  return new;
end $$;

create trigger prepare_questionnaire_template before insert or update on glowup.questionnaire_templates
  for each row execute function glowup_private.prepare_questionnaire_template();
create trigger audit after insert or update on glowup.questionnaire_templates
  for each row execute function glowup_private.audit();
create trigger prepare_questionnaire_assignment before insert on glowup.questionnaire_assignments
  for each row execute function glowup_private.prepare_questionnaire_assignment();
create trigger prepare_questionnaire_answer before update of answers on glowup.questionnaire_assignments
  for each row execute function glowup_private.prepare_questionnaire_answer();
create trigger audit after insert or update of answers on glowup.questionnaire_assignments
  for each row execute function glowup_private.audit_questionnaire_assignment();

revoke execute on function glowup_private.prepare_questionnaire_template(), glowup_private.prepare_questionnaire_assignment(),
  glowup_private.prepare_questionnaire_answer(), glowup_private.audit_questionnaire_assignment() from public, anon, authenticated;

-- I consigli già pubblicati mantengono il proprio pubblico; i nuovi consigli possono essere riservati ai clienti.
alter table glowup.tips add column clients_only boolean not null default false;
alter policy sel on glowup.tips using (
  glowup_private.is_team() or (glowup_private.has_profile()
    and (not clients_only or glowup_private.client_company() is not null)
    and status = 'pubblicato' and coalesce(publish_at, created_at) <= now())
);

-- Le immagini private seguono la visibilità della relativa scheda.
alter policy "glowup consigli lettura" on storage.objects using (
  bucket_id = 'glowup-consigli' and (glowup_private.is_team() or exists (
    select 1 from glowup.tips t where t.image_path = objects.name
  ))
);
