-- The task transition and its notification intent must commit together.
-- The retry worker can enqueue the messages after the HTTP response or a crash.
create table public.browser_action_notification_intents (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete restrict,
  actor_id uuid not null references public.users(id) on delete restrict,
  action text not null check (action in (
    'ACCEPT', 'BLOCK', 'RESUME', 'SUBMIT_REVIEW', 'COMPLETE_SELF',
    'APPROVE', 'REQUEST_REVISION', 'CANCEL', 'REOPEN'
  )),
  reason text,
  task_snapshot jsonb not null check (jsonb_typeof(task_snapshot) = 'object'),
  queued_at timestamptz,
  created_at timestamptz not null default now()
);

create index browser_action_notification_intents_pending_idx
  on public.browser_action_notification_intents (created_at, id)
  where queued_at is null;

alter table public.browser_action_notification_intents enable row level security;
revoke all on table public.browser_action_notification_intents from public, anon, authenticated;
grant select, insert, update on table public.browser_action_notification_intents to service_role;

create function public.perform_browser_task_action(
  p_task_id uuid,
  p_actor_id uuid,
  p_action text,
  p_new_status text,
  p_reason text,
  p_next_deadline timestamptz,
  p_mode text
) returns public.tasks
language plpgsql security invoker set search_path = '' as $$
declare
  v_task public.tasks;
  v_expected_status text;
begin
  v_expected_status := case p_action
    when 'ACCEPT' then 'IN_PROGRESS'
    when 'BLOCK' then 'BLOCKED'
    when 'RESUME' then 'IN_PROGRESS'
    when 'SUBMIT_REVIEW' then 'REVIEW'
    when 'COMPLETE_SELF' then 'DONE'
    when 'APPROVE' then 'DONE'
    when 'REQUEST_REVISION' then 'REVISION'
    when 'CANCEL' then 'CANCELLED'
    when 'REOPEN' then 'ASSIGNED'
    else null end;
  if v_expected_status is null or p_new_status is distinct from v_expected_status then
    raise exception 'invalid browser task action' using errcode = '22023';
  end if;

  if p_action = 'COMPLETE_SELF' and p_mode = 'SELF' then
    select * into v_task from public.complete_self_owned_task(p_task_id, p_actor_id, p_next_deadline);
  elsif p_action = 'SUBMIT_REVIEW' and p_mode = 'WORKFLOW_REVIEW' then
    select * into v_task from public.submit_workflow_step_for_review(p_task_id, p_actor_id, p_next_deadline);
  elsif p_mode = 'NORMAL' and p_action <> 'COMPLETE_SELF' and p_next_deadline is null then
    select * into v_task from public.transition_task_with_events(p_task_id, p_actor_id, p_new_status, p_reason);
  else
    raise exception 'invalid browser task action mode' using errcode = '22023';
  end if;

  insert into public.browser_action_notification_intents
    (task_id, actor_id, action, reason, task_snapshot)
  values (p_task_id, p_actor_id, p_action, p_reason, to_jsonb(v_task));
  return v_task;
end;
$$;

revoke all on function public.perform_browser_task_action(uuid, uuid, text, text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.perform_browser_task_action(uuid, uuid, text, text, text, timestamptz, text)
  to service_role;
