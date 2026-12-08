# AURA — Voice Identity and Enrolment

**Status:** Implementation design for the first identity milestone  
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
- Store passcodes only as server-side hashes; never in browser storage, logs, source control or model prompts.
- Rate-limit failed attempts and make invitation codes revocable/rotatable.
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

A user may pause from any enrolment state. Resume state should be durable, but unfinished raw audio should not be persisted by default. The user can repeat a stage after resuming.

## Proposed service boundaries

- `InvitationService`: validate Maker-issued invitations, expiry, revocation and attempt limits.
- `IdentityEnrollmentService`: stage progression, quality checks, pause/resume and completion.
- `SpeakerVerificationProvider`: create embeddings and return calibrated match scores.
- `IdentityRegistry`: store encrypted speaker templates and identity metadata.
- `ProfileAccessPolicy`: map authenticated identity to permitted profile data and capabilities.

## Implementation status — 8 December 2026

The first database foundation has been created in the dedicated Supabase project `aura-identity` (Mumbai, PostgreSQL 17). The schema is versioned in `supabase/migrations/20261208043000_create_private_voice_identity_foundation.sql`.

Created server-only tables:
- `private.invitation_codes`
- `private.identities`
- `private.enrollment_sessions`
- `private.enrollment_stage_records`
- `private.speaker_templates`
- `private.profile_permissions`

All six tables have RLS enabled. The `private` schema is not usable by `anon` or `authenticated`; only the server `service_role` has schema usage and table privileges. The schema is not exposed through the Data API. No raw audio is stored. Speaker-template rows are intentionally empty until a verification provider and encryption implementation are validated.

This is a database foundation only. The application does not yet call these tables; invitation issuance/validation, server-side passcode hashing, atomic attempt limiting, durable stage persistence, encryption-key management, and speaker verification remain implementation tasks. Do not treat the UI prototype as authentication.


## Implementation gate / honest status

The current AURA application has no integrated identity API or speaker-verification model. A passcode screen and reading wizard alone are onboarding UX, not voice recognition. Before enabling automatic recognition, select and validate a speaker-verification engine, establish secure server-side profile storage, and calibrate false-accept / false-reject thresholds on representative recordings and devices.

Until those gates pass, AURA must not claim that a user is voice-authenticated. It may use the passcode-authenticated session as a temporary identity.
