-- Existing templates remain team-visible; newly created employee templates are private.
-- Head-created templates remain shared to preserve the existing team workflow.
alter table public.task_templates add column is_shared boolean not null default true;
alter table public.task_templates alter column is_shared set default false;
create index task_templates_owner_active_idx on public.task_templates(created_by, name) where is_active;

alter table public.workflow_templates add column is_shared boolean not null default true;
alter table public.workflow_templates alter column is_shared set default false;
create index workflow_templates_owner_active_idx on public.workflow_templates(created_by, name) where is_active;

create or replace function public.save_task_template_version(
  p_actor_id uuid, p_source_template_id uuid, p_name text,
  p_deadline_offset_days integer, p_deadline_local_time time, p_checkpoints jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_item jsonb;
  v_source public.task_templates;
  v_actor_role text;
begin
  select role into v_actor_role from public.users where id = p_actor_id and is_active;
  if not found then raise exception 'active member required' using errcode = '42501'; end if;
  if char_length(btrim(p_name)) not between 1 and 120 or p_deadline_offset_days not between -365 and 365
     or p_deadline_local_time is null or jsonb_typeof(p_checkpoints) is distinct from 'array'
     or jsonb_array_length(p_checkpoints) not between 1 and 50 then
    raise exception 'invalid task template' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_checkpoints) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or char_length(btrim(coalesce(v_item->>'title', ''))) not between 1 and 200
       or (v_item - array['title', 'offsetDays', 'localTime']) <> '{}'::jsonb
       or coalesce(v_item->>'offsetDays', '') !~ '^-?[0-9]{1,3}$'
       or (v_item->>'offsetDays')::integer not between -365 and 365
       or coalesce(v_item->>'localTime', '18:00') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'invalid template checkpoint' using errcode = '22023';
    end if;
  end loop;
  if p_source_template_id is not null then
    select * into v_source from public.task_templates where id = p_source_template_id and is_active for update;
    if v_source.id is null then raise exception 'active template not found' using errcode = 'P0002'; end if;
    if v_source.created_by <> p_actor_id and not (v_source.is_shared and v_actor_role = 'HEAD_OF_MARKETING') then
      raise exception 'template belongs to another member' using errcode = '42501';
    end if;
    update public.task_templates set is_active = false where id = p_source_template_id;
  end if;
  insert into public.task_templates(replaces_id, name, deadline_offset_days, deadline_local_time, checkpoints, created_by, is_shared)
    values (p_source_template_id, btrim(p_name), p_deadline_offset_days, p_deadline_local_time, p_checkpoints, p_actor_id,
      coalesce(v_source.is_shared, v_actor_role = 'HEAD_OF_MARKETING'))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.archive_task_template(p_actor_id uuid, p_template_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  v_actor_role text;
begin
  select role into v_actor_role from public.users where id = p_actor_id and is_active;
  if not found then raise exception 'active member required' using errcode = '42501'; end if;
  update public.task_templates set is_active = false
    where id = p_template_id and is_active
      and (created_by = p_actor_id or (is_shared and v_actor_role = 'HEAD_OF_MARKETING'));
  return found;
end;
$$;

create or replace function public.create_task_from_template(
  p_creator_id uuid, p_assignee_id uuid, p_template_id uuid, p_event_on date,
  p_title text, p_description text, p_priority text, p_deadline_override timestamptz default null
) returns public.tasks language plpgsql security invoker set search_path = '' as $$
declare
  v_template public.task_templates;
  v_task public.tasks;
  v_due timestamptz;
  v_item jsonb;
  v_position integer := 0;
  v_local_time time;
begin
  select * into v_template from public.task_templates where id = p_template_id and is_active;
  if v_template.id is null or not (v_template.is_shared or v_template.created_by = p_creator_id) then
    raise exception 'active template not found' using errcode = 'P0002';
  end if;
  if p_event_on is null then raise exception 'event date required' using errcode = '22023'; end if;
  v_due := coalesce(p_deadline_override,
    ((p_event_on + v_template.deadline_offset_days)::timestamp + v_template.deadline_local_time) at time zone 'Asia/Tashkent');
  if v_due <= statement_timestamp() then raise exception 'deadline must be future' using errcode = '22023'; end if;
  select * into v_task from public.create_task_with_event_v2(
    p_creator_id, p_assignee_id, p_title, p_description, p_priority, v_due,
    null::bigint, null::uuid, null::timestamptz);
  insert into public.task_template_instances(task_id, template_id, event_on, deadline_is_auto)
    values (v_task.id, v_template.id, p_event_on, p_deadline_override is null);
  for v_item in select value from jsonb_array_elements(v_template.checkpoints) loop
    v_position := v_position + 1;
    v_local_time := coalesce(v_item->>'localTime', '18:00')::time;
    insert into public.task_checkpoints(task_id, title, due_at, position, created_by,
      template_offset_days, template_local_time)
    values (v_task.id, v_item->>'title',
      ((p_event_on + (v_item->>'offsetDays')::integer)::timestamp + v_local_time) at time zone 'Asia/Tashkent',
      v_position, p_creator_id, (v_item->>'offsetDays')::integer, v_local_time);
  end loop;
  insert into public.task_events(task_id, actor_id, event_type, new_value, metadata)
    values(v_task.id, p_creator_id, 'TASK_TEMPLATE_APPLIED',
      jsonb_build_object('templateId', v_template.id, 'eventOn', p_event_on), '{}'::jsonb);
  return v_task;
end;
$$;

create or replace function public.save_workflow_template_version(
  p_actor_id uuid, p_source_template_id uuid, p_name text,
  p_description text, p_steps jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_step record;
  v_checkpoint jsonb;
  v_actor_role text;
  v_source public.workflow_templates;
begin
  select role into v_actor_role from public.users where id = p_actor_id and is_active;
  if not found then raise exception 'active member required' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 or
     char_length(coalesce(p_description, '')) > 2000 or
     coalesce(jsonb_typeof(p_steps), '') <> 'array' or
     jsonb_array_length(p_steps) not between 1 and 50 then
    raise exception 'invalid workflow template details' using errcode = '22023';
  end if;
  if p_source_template_id is not null then
    select * into v_source from public.workflow_templates where id = p_source_template_id and is_active for update;
    if v_source.id is null then raise exception 'active source template not found' using errcode = 'P0002'; end if;
    if v_source.created_by is distinct from p_actor_id and not (v_source.is_shared and v_actor_role = 'HEAD_OF_MARKETING') then
      raise exception 'template belongs to another member' using errcode = '42501';
    end if;
  end if;
  insert into public.workflow_templates (id, slug, name, description, is_system, created_by, is_shared)
  values (v_id, 'custom-' || v_id::text, btrim(p_name), nullif(btrim(p_description), ''), false, p_actor_id,
    coalesce(v_source.is_shared, v_actor_role = 'HEAD_OF_MARKETING'));
  for v_step in select value, ordinality from jsonb_array_elements(p_steps) with ordinality loop
    if jsonb_typeof(v_step.value) <> 'object' or
       char_length(btrim(coalesce(v_step.value ->> 'title', ''))) not between 1 and 200 or
       char_length(coalesce(v_step.value ->> 'description', '')) > 5000 or
       coalesce(v_step.value ->> 'assigneeRole', '') not in
         ('OPERATOR_VIDEO_EDITOR', 'CONTENT_MARKETER', 'DIGITAL_MARKETER', 'SMM_MANAGER', 'HEAD_OF_MARKETING') or
       coalesce(v_step.value ->> 'priority', '') not in ('high', 'normal', 'low') or
       coalesce(jsonb_typeof(v_step.value -> 'checkpointTitles'), 'array') <> 'array' or
       jsonb_array_length(coalesce(v_step.value -> 'checkpointTitles', '[]'::jsonb)) > 50 or
       coalesce(v_step.value ->> 'videoKind', '') not in ('', 'SHOOT', 'EDIT') or
       (coalesce(v_step.value ->> 'videoKind', '') <> '' and
        v_step.value ->> 'assigneeRole' <> 'OPERATOR_VIDEO_EDITOR') then
      raise exception 'invalid workflow step' using errcode = '22023';
    end if;
    if v_step.value ->> 'estimatedMinutes' is not null and
      (coalesce(v_step.value ->> 'estimatedMinutes', '') !~ '^[0-9]{1,5}$' or
       (v_step.value ->> 'estimatedMinutes')::integer not between 5 and 10080) then
      raise exception 'invalid estimated minutes' using errcode = '22023';
    end if;
    for v_checkpoint in select value from jsonb_array_elements(coalesce(v_step.value -> 'checkpointTitles', '[]'::jsonb)) loop
      if jsonb_typeof(v_checkpoint) <> 'string' or char_length(btrim(v_checkpoint #>> '{}')) not between 1 and 200 then
        raise exception 'invalid checkpoint title' using errcode = '22023';
      end if;
    end loop;
    insert into public.workflow_template_steps
      (template_id, position, title, description, assignee_role, priority, due_after_hours,
       estimated_minutes, checkpoint_titles, video_kind)
    values (
      v_id, v_step.ordinality, btrim(v_step.value ->> 'title'), nullif(btrim(v_step.value ->> 'description'), ''),
      v_step.value ->> 'assigneeRole', v_step.value ->> 'priority', 24,
      (v_step.value ->> 'estimatedMinutes')::integer,
      array(select btrim(value) from jsonb_array_elements_text(coalesce(v_step.value -> 'checkpointTitles', '[]'::jsonb))),
      nullif(v_step.value ->> 'videoKind', '')
    );
  end loop;
  if p_source_template_id is not null then
    update public.workflow_templates set is_active = false where id = p_source_template_id;
  end if;
  return v_id;
end;
$$;

create function public.archive_workflow_template(p_actor_id uuid, p_template_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  v_actor_role text;
begin
  select role into v_actor_role from public.users where id = p_actor_id and is_active;
  if not found then raise exception 'active member required' using errcode = '42501'; end if;
  update public.workflow_templates set is_active = false
    where id = p_template_id and is_active
      and (created_by = p_actor_id or (is_shared and v_actor_role = 'HEAD_OF_MARKETING'));
  return found;
end;
$$;


create or replace function public.start_workflow_run_v2(
  p_template_id uuid, p_actor_id uuid, p_subject text,
  p_first_deadline timestamptz, p_step_assignments jsonb
) returns public.tasks
language plpgsql security invoker set search_path = '' as $$
declare
  v_step public.workflow_template_steps;
  v_run public.workflow_runs;
  v_task public.tasks;
  v_owner uuid;
  v_participants uuid[];
  v_title text;
  v_position integer;
begin
  if not exists (select 1 from public.users where id = p_actor_id and is_active) then
    raise exception 'active member required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workflow_templates
    where id = p_template_id and is_active and (is_shared or created_by = p_actor_id)) or
     char_length(btrim(coalesce(p_subject, ''))) not between 1 and 200 or
     p_first_deadline is null or p_first_deadline <= statement_timestamp() or
     coalesce(jsonb_typeof(p_step_assignments), '') <> 'object' then
    raise exception 'invalid workflow start' using errcode = '22023';
  end if;
  for v_step in select * from public.workflow_template_steps where template_id = p_template_id order by position loop
    if coalesce(jsonb_typeof(p_step_assignments -> v_step.id::text), '') <> 'object' or
       coalesce(jsonb_typeof(p_step_assignments -> v_step.id::text -> 'participantIds'), '') <> 'array' then
      raise exception 'every step needs an owner and participants list' using errcode = '22023';
    end if;
    v_owner := (p_step_assignments -> v_step.id::text ->> 'ownerId')::uuid;
    if not exists (select 1 from public.users where id = v_owner and is_active) or
       exists (
         select 1 from jsonb_array_elements_text(p_step_assignments -> v_step.id::text -> 'participantIds') member
         where not exists (select 1 from public.users where id = member.value::uuid and is_active)
       ) then
      raise exception 'workflow owner or participant is inactive' using errcode = '22023';
    end if;
  end loop;
  select * into v_step from public.workflow_template_steps where template_id = p_template_id order by position limit 1;
  if not found then raise exception 'workflow has no steps' using errcode = '22023'; end if;
  v_owner := (p_step_assignments -> v_step.id::text ->> 'ownerId')::uuid;
  v_participants := array(
    select distinct member.value::uuid from jsonb_array_elements_text(p_step_assignments -> v_step.id::text -> 'participantIds') member
    where member.value::uuid <> v_owner
  );
  insert into public.workflow_runs (template_id, created_by, subject, assignee_map, step_assignments, current_position)
  values (p_template_id, p_actor_id, btrim(p_subject), '{}'::jsonb, p_step_assignments, v_step.position)
  returning * into v_run;
  insert into public.tasks
    (title, description, priority, status, creator_id, assignee_id, participant_ids, deadline, workflow_run_id, workflow_step_id)
  values
    (v_run.subject || ' — ' || v_step.title, v_step.description, v_step.priority, 'IN_PROGRESS',
     p_actor_id, v_owner, v_participants, p_first_deadline, v_run.id, v_step.id)
  returning * into v_task;
  insert into public.task_events (task_id, actor_id, event_type, new_value, metadata) values
    (v_task.id, p_actor_id, 'TASK_CREATED', jsonb_build_object('title', v_task.title, 'assigneeId', v_owner, 'deadline', v_task.deadline), jsonb_build_object('workflowRunId', v_run.id, 'workflowStepId', v_step.id)),
    (v_task.id, p_actor_id, 'WORKFLOW_STARTED', to_jsonb(v_run.subject), jsonb_build_object('workflowRunId', v_run.id, 'templateId', p_template_id)),
    (v_task.id, p_actor_id, 'WORKFLOW_STEP_ACTIVATED', to_jsonb(v_step.position), jsonb_build_object('workflowRunId', v_run.id, 'workflowStepId', v_step.id));
  for v_title, v_position in select title, ordinality from unnest(v_step.checkpoint_titles) with ordinality as checkpoint(title, ordinality) loop
    insert into public.task_checkpoints (task_id, title, position, created_by)
    values (v_task.id, v_title, v_position, p_actor_id);
    insert into public.task_events (task_id, actor_id, event_type, new_value, metadata)
    values (v_task.id, p_actor_id, 'CHECKPOINT_ADDED', jsonb_build_object('title', v_title), jsonb_build_object('source', 'WORKFLOW_TEMPLATE'));
  end loop;
  if (v_task.title || E'\n' || coalesce(v_task.description, '')) ~* '(^|[^[:alnum:]_])#posting([^[:alnum:]_]|$)' then
    perform private.attach_posting_checklist(v_task.id);
    insert into public.task_events (task_id, actor_id, event_type, new_value, metadata)
    values (v_task.id, p_actor_id, 'POSTING_CHECKLIST_CREATED', to_jsonb('POSTING'::text), jsonb_build_object('workflowRunId', v_run.id));
  end if;
  return v_task;
end;
$$;

-- Public schema stays server-only even when application members gain template rights.
revoke all on function public.save_task_template_version(uuid, uuid, text, integer, time, jsonb) from public, anon, authenticated;
revoke all on function public.archive_task_template(uuid, uuid) from public, anon, authenticated;
revoke all on function public.create_task_from_template(uuid, uuid, uuid, date, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.save_workflow_template_version(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.archive_workflow_template(uuid, uuid) from public, anon, authenticated;
revoke all on function public.start_workflow_run_v2(uuid, uuid, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.save_task_template_version(uuid, uuid, text, integer, time, jsonb) to service_role;
grant execute on function public.archive_task_template(uuid, uuid) to service_role;
grant execute on function public.create_task_from_template(uuid, uuid, uuid, date, text, text, text, timestamptz) to service_role;
grant execute on function public.save_workflow_template_version(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.archive_workflow_template(uuid, uuid) to service_role;
grant execute on function public.start_workflow_run_v2(uuid, uuid, text, timestamptz, jsonb) to service_role;
