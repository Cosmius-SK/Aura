create or replace function public.save_aura_speaker_template(
  p_session_digest text,
  p_provider text,
  p_model_version text,
  p_encrypted_embedding_base64 text,
  p_encryption_key_version text,
  p_quality_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session private.identity_sessions%rowtype;
  v_identity_status text;
  v_existing_samples integer;
begin
  if p_provider is null or length(p_provider) > 120
     or p_model_version is null or length(p_model_version) > 160
     or p_encryption_key_version is null or length(p_encryption_key_version) > 80
     or p_encrypted_embedding_base64 is null
     or length(p_encrypted_embedding_base64) > 100000
     or p_session_digest is null or length(p_session_digest) <> 64
     or coalesce(p_quality_metadata->>'stage', '') not in ('words', 'phrases', 'sentences', 'paragraph') then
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

  select status into v_identity_status
  from private.identities
  where id = v_session.identity_id;

  if v_identity_status not in ('enrolling', 'pending') then
    return jsonb_build_object('ok', false);
  end if;

  select count(*) into v_existing_samples
  from private.speaker_templates
  where identity_id = v_session.identity_id
    and provider = p_provider
    and model_version = p_model_version
    and revoked_at is null;

  if v_existing_samples >= 30 then
    return jsonb_build_object('ok', false, 'sample_limit_reached', true);
  end if;

  insert into private.speaker_templates(
    identity_id, provider, model_version, encrypted_embedding,
    encryption_key_version, sample_count, quality_metadata
  ) values (
    v_session.identity_id, p_provider, p_model_version,
    decode(p_encrypted_embedding_base64, 'base64'),
    p_encryption_key_version, 1,
    coalesce(p_quality_metadata, '{}'::jsonb)
  );

  update private.enrollment_stage_records
  set sample_count = sample_count + 1,
      status = 'in_progress',
      quality_status = 'passed',
      quality_metadata = coalesce(p_quality_metadata, '{}'::jsonb),
      updated_at = now()
  where enrollment_session_id = v_session.enrollment_session_id
    and stage = p_quality_metadata->>'stage';

  return jsonb_build_object('ok', true);
exception
  when others then
    return jsonb_build_object('ok', false);
end;
$$;

revoke all on function public.save_aura_speaker_template(text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_aura_speaker_template(text, text, text, text, text, jsonb) to service_role;

comment on function public.save_aura_speaker_template is 'Persists one authenticated enrolment speaker embedding encrypted by the application; raw audio is never stored.';
