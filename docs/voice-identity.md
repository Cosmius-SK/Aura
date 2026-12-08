# AURA — Voice Identity and Enrolment

**Status:** Identity foundation and enrolment session API implemented; audio verification not implemented  
**Branch:** `feature/voice-identity-enrollment`

## Product flow

1. AURA detects speech but has no sufficiently confident enrolled speaker match.
2. AURA does not start an ordinary conversation. It asks for the invitation passcode.
3. The user enters a Maker-issued invitation passcode.
4. After validation, AURA asks for the user's preferred name.
5. AURA guides the user through voice enrolment:
   - Stage 1: structured words
   - Stage 2: short phrases
   - Stage 3: longer sentences
   - Stage 4: a natural paragraph
6. The user can pause at any point and resume later.
7. The enrolment service checks recording quality and sample coverage. It asks for additional samples when quality is insufficient.
8. Only after a speaker-verification profile is successfully created does AURA mark the user as enrolled.
9. On later sessions, AURA matches the speaker to an enrolled profile and loads only that user's preferences, memories and permissions.

## Security boundaries

- An invitation passcode is an enrolment credential, not a voiceprint and not a permanent identity.
- Store passcodes only as server-side HMAC digests; never in browser storage, logs, source control or model prompts.
- Rate-limit invitation validation attempts and make invitation codes revocable/rotatable.
- Voice matching is probabilistic. A match must use calibrated thresholds and an explicit uncertain state.
- Do not grant privileged actions solely from a voice match. Require fresh step-up authentication for sensitive Maker actions.
- Do not treat voice matching as liveness detection. Replay and synthetic-voice attacks need separate anti-spoofing controls.
- Do not retain raw enrolment audio after feature extraction unless the user explicitly opts in.
- Store speaker embeddings encrypted at rest, restrict access by profile ownership, and support deletion/re-enrolment.
- Keep identity matching separate from profile permissions and conversation personalisation.

## Enrolment quality

The four-stage reading sequence is useful for coverage, but the words themselves are not the identity. A speaker-verification model must derive embeddings from clean speech and compare later speech against an enrolled template.

The enrolment workflow should:
- collect multiple independent utterances rather than one continuous recording only;
- include natural, unscripted speech as a final calibration sample;
- detect clipping, low signal, silence and excessive background noise;
- collect enough speech to meet the selected model's documented minimum;
- evaluate intra-speaker consistency and enrolment confidence;
- test against fresh phrases not used during enrolment.

A completed reading script must not automatically mean a successful voice profile. The model's quality and confidence checks are the completion gate.

## Application states

`unknown` → `invitation_required` → `passcode_verified` → `name_required` → `enrolling_words` → `enrolling_phrases` → `enrolling_sentences` → `enrolling_paragraph` → `profile_pending_validation` → `enrolled`

A user may pause from any enrolment state. Resume state is durable for the seven-day enrolment session. Raw audio is not persisted.

## Implemented backend

The dedicated Supabase project is `aura-identity` (Mumbai, PostgreSQL 17). The schema is versioned in:
- `supabase/migrations/20261208043000_create_private_voice_identity_foundation.sql`
- `supabase/migrations/20261208050000_add_enrollment_sessions_and_rpc.sql`

Private tables:
- `private.invitation_codes`
- `private.identities`
- `private.enrollment_sessions`
- `private.enrollment_stage_records`
- `private.speaker_templates`
- `private.profile_permissions`
- `private.identity_sessions`
- `private.enrollment_rate_limits`

All eight tables have RLS enabled. The `private` schema is not usable by `anon` or `authenticated`; only `service_role` has schema usage and table privileges. Public RPC functions are executable only by `service_role`. They use invoker privileges, not `SECURITY DEFINER`.

Implemented API routes:
- `POST /api/identity/invitations`: Maker-secret-protected invitation creation. Returns a random passcode once; stores only its HMAC digest. Default one use, configurable expiry and use cap.
- `POST /api/identity/enroll`: validates an invitation, applies an hourly hashed-source attempt limit, creates an identity and enrolment, and issues an opaque seven-day HttpOnly/SameSite=Strict cookie. Only the HMAC digest of the session token is stored.
- `GET /api/identity/enrollment`: retrieves the active enrolment from the HttpOnly session.
- `PATCH /api/identity/enrollment`: persists stage selection and pause/resume state.

The UI at `/identity` now calls these APIs. It deliberately does not mark voice stages as verified or completed. The reading prompts are currently navigation/progress only; no microphone recording or audio-quality analysis is connected.

## Required server environment

The endpoints require these server-only environment variables:
- `AURA_SUPABASE_URL`
- `AURA_SUPABASE_SECRET_KEY` (modern Supabase secret key; never expose in browser)
- `AURA_INVITATION_PEPPER` (independent high-entropy secret)
- `AURA_SESSION_SECRET` (independent high-entropy secret)
- `AURA_MAKER_SECRET` (independent high-entropy Maker API credential)

The example names are documented in `.env.example`. Real values are not committed. The API endpoints are not operational until the variables are configured in the runtime environment. No production deployment has been made from this branch.

## Verification performed

- Applied both migrations to `aura-identity`.
- Exercised invitation creation, enrolment creation, enrolment retrieval, and stage update in a transactional SQL verification; test rows were deleted afterward.
- Confirmed all eight private tables have RLS enabled.
- Confirmed `anon` and `authenticated` cannot execute the four identity RPC functions; `service_role` can.
- Supabase security/performance/health checks returned no warning- or critical-severity issues.
- GitHub Actions has been configured to run on pushes to this feature branch. A workflow run has not yet been observed.
- TypeScript/build checks have not yet been run locally or in CI.

## Remaining implementation gates

1. Configure the required secrets in the preview runtime, then verify the API end-to-end.
2. Add audio capture and explicit per-stage sample upload without persistent raw-audio retention.
3. Select and validate a speaker-verification engine and embedding encryption/key-management approach.
4. Calibrate false-accept / false-reject thresholds on representative recordings and devices.
5. Add Maker UI, invitation revocation, identity deletion/re-enrolment, and permission management.
6. Add automated route, abuse/rate-limit, session expiry, and security tests.

Until those gates pass, AURA must not claim that a user is voice-authenticated. A valid invitation currently establishes only a temporary enrolment session.
