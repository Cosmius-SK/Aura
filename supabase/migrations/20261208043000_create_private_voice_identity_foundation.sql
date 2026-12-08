create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table private.invitation_codes (
  id uuid primary key default gen_random_uuid(),
  code_digest text not null unique,
  label text,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  max_uses integer not null default 1 check (max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  created_by_identity_id uuid
);

create table private.identities (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  status text not null default 'pending'
    check (status in ('pending', 'enrolling', 'enrolled', 'suspended', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table private.invitation_codes
  add constraint invitation_codes_created_by_fkey
  foreign key (created_by_identity_id) references private.identities(id) on delete set null;

create table private.enrollment_sessions (
  id uuid primary key default gen_random_uuid(),
  identity_id uuid not null references private.identities(id) on delete cascade,
  invitation_code_id uuid references private.invitation_codes(id) on delete set null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'paused', 'pending_validation', 'completed', 'abandoned')),
  current_stage text not null default 'words'
    check (current_stage in ('words', 'phrases', 'sentences', 'paragraph')),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table private.enrollment_stage_records (
  id uuid primary key default gen_random_uuid(),
  enrollment_session_id uuid not null references private.enrollment_sessions(id) on delete cascade,
  stage text not null check (stage in ('words', 'phrases', 'sentences', 'paragraph')),
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'needs_retry', 'completed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  sample_count integer not null default 0 check (sample_count >= 0),
  quality_status text not null default 'not_assessed'
    check (quality_status in ('not_assessed', 'passed', 'failed', 'needs_more_samples')),
  quality_metadata jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (enrollment_session_id, stage)
);

create table private.speaker_templates (
  id uuid primary key default gen_random_uuid(),
  identity_id uuid not null references private.identities(id) on delete cascade,
  provider text not null,
  model_version text not null,
  encrypted_embedding bytea not null,
  encryption_key_version text not null,
  sample_count integer not null check (sample_count > 0),
  quality_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (identity_id, provider, model_version)
);

create table private.profile_permissions (
  id uuid primary key default gen_random_uuid(),
  identity_id uuid not null references private.identities(id) on delete cascade,
  permission_key text not null,
  enabled boolean not null default false,
  granted_by_identity_id uuid references private.identities(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (identity_id, permission_key)
);

create index enrollment_sessions_identity_updated_idx
  on private.enrollment_sessions (identity_id, updated_at desc);
create index enrollment_stage_records_session_stage_idx
  on private.enrollment_stage_records (enrollment_session_id, stage);
create index speaker_templates_identity_active_idx
  on private.speaker_templates (identity_id) where revoked_at is null;
create index profile_permissions_identity_idx
  on private.profile_permissions (identity_id);

create index invitation_codes_created_by_idx
  on private.invitation_codes (created_by_identity_id);
create index enrollment_sessions_invitation_code_idx
  on private.enrollment_sessions (invitation_code_id);
create index profile_permissions_granted_by_idx
  on private.profile_permissions (granted_by_identity_id);

alter table private.invitation_codes enable row level security;
alter table private.identities enable row level security;
alter table private.enrollment_sessions enable row level security;
alter table private.enrollment_stage_records enable row level security;
alter table private.speaker_templates enable row level security;
alter table private.profile_permissions enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema private to service_role;

alter default privileges in schema private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema private
  grant select, insert, update, delete on tables to service_role;

comment on schema private is 'Server-only AURA identity and voice-enrolment data; not exposed through the Data API.';
comment on table private.invitation_codes is 'Stores keyed passcode digests only; plaintext invitation codes must never be stored.';
comment on table private.identities is 'AURA identity records; identity matching is separate from permissions.';
comment on table private.enrollment_sessions is 'Durable resumable enrolment workflow state; no raw audio is persisted.';
comment on table private.enrollment_stage_records is 'Per-stage progress and quality metadata; audio payloads are intentionally excluded.';
comment on table private.speaker_templates is 'Encrypted speaker embeddings only; populate only after a verification provider and encryption path are validated.';
comment on table private.profile_permissions is 'Explicit profile capability grants, separate from speaker matching.';
