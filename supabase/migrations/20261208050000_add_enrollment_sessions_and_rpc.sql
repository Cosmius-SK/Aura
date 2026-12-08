create table private.identity_sessions (
  id uuid primary key default gen_random_uuid(),
  identity_id uuid not null references private.identities(id) on delete cascade,
  enrollment_session_id uuid not null references private.enrollment_sessions(id) on delete cascade,
  session_digest text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table private.enrollment_rate_limits (
  rate_key_digest text not null,
  window_started_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  primary key (rate_key_digest, window_started_at)
);

create index identity_sessions_enrollment_idx
  on private.identity_sessions (enrollment_session_id) where revoked_at is null;
create index identity_sessions_expiry_idx
  on private.identity_sessions (expires_at);
create index enrollment_rate_limits_window_idx
  on private.enrollment_rate_limits (window_started_at);

alter table private.identity_sessions enable row level security;
alter table private.enrollment_rate_limits enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema private to service_role;

create or replace function public.start_aura_enrollment(
  p_code_digest text,
  p_rate_key_digest text,
  p_display_name text,
  p_session_digest text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_attempts integer;
  v_invitation private.invitation_codes%rowtype;
  v_identity_id uuid;
  v_enrollment_id uuid;
  v_expires_at timestamptz := now() + interval '7 days';
begin
  if p_display_name is null or length(trim(p_display_name)) not between 1 and 80
     or p_code_digest is null or length(p_code_digest) <> 64
     or p_rate_key_digest is null or length(p_rate_key_digest) <> 64
     or p_session_digest is null or length(p_session_digest) <> 64 then
    return jsonb_build_object('ok', false);
  end if;

  v_window := date_trunc('hour', now());
  insert into private.enrollment_rate_limits(rate_key_digest, window_started_at, attempts)
  values (p_rate_key_digest, v_window, 1)
  on conflict (rate_key_digest, window_started_at)
  do update set attempts = private.enrollment_rate_limits.attempts + 1
  returning attempts into v_attempts;

  if v_attempts > 10 then
    return jsonb_build_object('ok', false, 'rate_limited', true);
  end if;

  select * into v_invitation
  from private.invitation_codes
  where code_digest = p_code_digest
  for update;

  if not found
     or v_invitation.revoked_at is not null
     or (v_invitation.expires_at is not null and v_invitation.expires_at <= now())
     or v_invitation.uses_count >= v_invitation.max_uses
     or (v_invitation.locked_until is not null and v_invitation.locked_until > now()) then
    return jsonb_build_object('ok', false);
  end if;

  update private.invitation_codes
  set uses_count = uses_count + 1
  where id = v_invitation.id;

  insert into private.identities(display_name, status)
  values (trim(p_display_name), 'enrolling')
  returning id into v_identity_id;

  insert into private.enrollment_sessions(identity_id, invitation_code_id, status, current_stage)
  values (v_identity_id, v_invitation.id, 'in_progress', 'words')
  returning id into v_enrollment_id;

  insert into private.enrollment_stage_records(enrollment_session_id, stage)
  values
    (v_enrollment_id, 'words'),
    (v_enrollment_id, 'phrases'),
    (v_enrollment_id, 'sentences'),
    (v_enrollment_id, 'paragraph');

  insert into private.identity_sessions(identity_id, enrollment_session_id, session_digest, expires_at)
  values (v_identity_id, v_enrollment_id, p_session_digest, v_expires_at);

  return jsonb_build_object(
    'ok', true,
    'identity_id', v_identity_id,
    'enrollment_session_id', v_enrollment_id,
    'expires_at', v_expires_at
  );
end;
$$;

create or replace function public.get_aura_enrollment(p_session_digest text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session private.identity_sessions%rowtype;
  v_enrollment private.enrollment_sessions%rowtype;
  v_identity private.identities%rowtype;
  v_stages jsonb;
begin
  select * into v_session
  from private.identity_sessions
  where session_digest = p_session_digest
    and revoked_at is null
    and expires_at > now();

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_enrollment
  from private.enrollment_sessions
  where id = v_session.enrollment_session_id;

  select * into v_identity
  from private.identities
  where id = v_session.identity_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'stage', stage,
    'status', status,
    'attempt_count', attempt_count,
    'sample_count', sample_count,
    'quality_status', quality_status
  ) order by case stage
    when 'words' then 1 when 'phrases' then 2
    when 'sentences' then 3 when 'paragraph' then 4 end), '[]'::jsonb)
  into v_stages
  from private.enrollment_stage_records
  where enrollment_session_id = v_enrollment.id;

  return jsonb_build_object(
    'ok', true,
    'identity', jsonb_build_object('id', v_identity.id, 'display_name', v_identity.display_name, 'status', v_identity.status),
    'enrollment', jsonb_build_object('id', v_enrollment.id, 'status', v_enrollment.status, 'current_stage', v_enrollment.current_stage, 'updated_at', v_enrollment.updated_at),
    'stages', v_stages
  );
end;
$$;

create or replace function public.update_aura_enrollment_progress(
  p_session_digest text,
  p_stage text,
  p_action text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session private.identity_sessions%rowtype;
  v_enrollment private.enrollment_sessions%rowtype;
begin
  if p_stage not in ('words', 'phrases', 'sentences', 'paragraph')
     or p_action not in ('resume', 'pause', 'begin') then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_session
  from private.identity_sessions
  where session_digest = p_session_digest
    and revoked_at is null
    and expires_at > now();

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_enrollment
  from private.enrollment_sessions
  where id = v_session.enrollment_session_id
  for update;

  update private.enrollment_sessions
  set current_stage = p_stage,
      status = case when p_action = 'pause' then 'paused' else 'in_progress' end,
      updated_at = now()
  where id = v_enrollment.id;

  update private.enrollment_stage_records
  set status = case when p_action = 'pause' then 'in_progress' else 'in_progress' end,
      attempt_count = case when p_action = 'begin' then attempt_count + 1 else attempt_count end,
      updated_at = now()
  where enrollment_session_id = v_enrollment.id and stage = p_stage;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.start_aura_enrollment(text, text, text, text) from public, anon, authenticated;
revoke all on function public.get_aura_enrollment(text) from public, anon, authenticated;
revoke all on function public.update_aura_enrollment_progress(text, text, text) from public, anon, authenticated;
grant execute on function public.start_aura_enrollment(text, text, text, text) to service_role;
grant execute on function public.get_aura_enrollment(text) to service_role;
grant execute on function public.update_aura_enrollment_progress(text, text, text) to service_role;

comment on table private.identity_sessions is 'Opaque, short-lived enrolment sessions; only HMAC digests of browser tokens are stored.';
comment on table private.enrollment_rate_limits is 'Hourly hashed-source attempt counters for invitation validation; raw IP addresses are not stored.';
