# AURA — Voice Identity and Enrolment

**Status:** Identity foundation and resumable enrolment API implemented; ECAPA-TDNN inference service scaffold added; application integration and encrypted template persistence remain gated.
**Branch:** `feature/voice-identity-enrollment`

## Product flow

1. AURA detects speech but has no sufficiently confident enrolled speaker match.
2. AURA does not start an ordinary conversation. It asks for the invitation passcode.
3. The user enters a Maker-issued invitation passcode.
4. After validation, AURA asks for the user's preferred name.
5. AURA guides the user through voice enrolment: structured words, short phrases, longer sentences, and a natural paragraph.
6. The user can pause at any point and resume later.
7. The enrolment service checks recording quality and sample coverage.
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

## Speaker-verification engine

The feature branch now contains `services/speaker-recognition`, an isolated
CPU service using SpeechBrain ECAPA-TDNN
(`speechbrain/spkrec-ecapa-voxceleb`, Apache-2.0). It creates normalized
speaker embeddings and compares embeddings with cosine similarity. Raw uploads
are processed in memory and are not persisted.

The service deliberately returns `uncertain` unless an operator configures a
threshold. No universal threshold is safe to assume: calibration must use
representative enrolled speakers, non-enrolled speakers, family members with
similar voices, device/microphone variation, background noise, languages, and
replay/synthetic samples.

The service is not deployed or connected to the Next.js application yet.
Vercel functions are not used to host PyTorch inference. A private service URL
and bearer key, a server-side Next.js adapter, authenticated sample submission,
encrypted embedding persistence, and deletion/re-enrolment flows are still
required. Do not configure a public client-side model endpoint.

## Enrolment quality

The four-stage reading sequence is useful for coverage, but the words themselves are not the identity. A speaker-verification model must derive embeddings from clean speech and compare later speech against an enrolled template.

The workflow should collect multiple independent utterances, include natural unscripted speech, detect clipping/low signal/silence/noise, and evaluate intra-speaker consistency. A completed reading script must not automatically mean a successful voice profile.

## Existing backend

The dedicated Supabase project is `aura-identity` (Mumbai, PostgreSQL 17). The schema is versioned in:
- `supabase/migrations/20261208043000_create_private_voice_identity_foundation.sql`
- `supabase/migrations/20261208050000_add_enrollment_sessions_and_rpc.sql`

Private tables include invitation codes, identities, enrolment sessions and stage records, speaker templates, profile permissions, identity sessions and rate limits. All eight tables have RLS enabled; access is server-only through service-role RPCs.

The current `speaker_templates.encrypted_embedding` field is not populated. No encryption/key-management implementation has been validated.

## Required runtime secrets

- `AURA_SUPABASE_URL`
- `AURA_SUPABASE_SECRET_KEY`
- `AURA_INVITATION_PEPPER`
- `AURA_SESSION_SECRET`
- `AURA_MAKER_SECRET`

The inference service additionally requires `AURA_SPEAKER_SERVICE_KEY`. The Next.js server adapter will require a private `AURA_SPEAKER_SERVICE_URL`. Never expose either in browser code.

## Remaining implementation gates

1. Deploy the inference service to a controlled CPU host and pin a reviewed model revision.
2. Add server-side service authentication and request-size/rate limits to the Next.js adapter.
3. Encrypt embeddings with authenticated encryption and a versioned key; persist only encrypted templates.
4. Wire the enrolment UI to submit samples and track stage quality from model results.
5. Calibrate false-accept/false-reject thresholds using representative test data.
6. Add anti-spoofing/liveness controls, Maker UI, invitation revocation, identity deletion/re-enrolment and permission management.
7. Add automated service, API, abuse/rate-limit, session expiry and privacy tests.

Until these gates pass, AURA must not claim that a user is voice-authenticated. A valid invitation establishes only a temporary enrolment session.
