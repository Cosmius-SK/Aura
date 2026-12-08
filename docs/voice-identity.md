# AURA — Voice Identity and Enrolment

**Status:** Identity foundation, ECAPA-TDNN inference scaffold, authenticated server-side sample route, and encrypted template persistence RPC implemented. External model deployment, UI consent/integration, verification, and calibration remain gated.
**Branch:** `feature/voice-identity-enrollment`

## Product flow

1. AURA detects speech but has no sufficiently confident enrolled speaker match.
2. AURA asks for the invitation passcode.
3. The user enters a Maker-issued invitation passcode.
4. After validation, AURA asks for the user's preferred name.
5. AURA guides the user through structured words, short phrases, longer sentences, and a natural paragraph.
6. The user can pause and resume later.
7. Samples are processed by the private speaker service only after explicit user consent.
8. The service creates embeddings; the Next.js server encrypts them before persistence.
9. Only after model quality, consistency, and confidence checks pass may AURA mark a profile as enrolled.

## Security boundaries

- Invitation passcodes are credentials, not voiceprints.
- Store only HMAC digests of passcodes and session tokens.
- Voice matching is probabilistic and must retain an uncertain state.
- Never grant privileged actions solely from a voice match.
- Similarity is not liveness detection; replay and synthetic-voice attacks need separate anti-spoofing controls.
- Raw audio must not be persisted by AURA.
- Speaker embeddings are sensitive biometric data and must be encrypted at rest, access-controlled, and deletable.
- Identity matching remains separate from permissions and personalisation.

## Speaker-verification engine

The feature branch contains `services/speaker-recognition`, a CPU inference service using SpeechBrain ECAPA-TDNN
(`speechbrain/spkrec-ecapa-voxceleb`, Apache-2.0). It creates normalized embeddings and compares them using cosine similarity. The default decision is `uncertain`; no threshold is enabled without calibration.

The Next.js route `POST /api/identity/speaker-samples` accepts an enrolment-session cookie and one audio sample, forwards it to the inference service using a server-side bearer key, encrypts the returned embedding using AES-256-GCM, and persists only the encrypted envelope via the restricted Supabase RPC. The audio is not written to storage.

Required runtime variables:
- Existing identity secrets: `AURA_SUPABASE_URL`, `AURA_SUPABASE_SECRET_KEY`, `AURA_INVITATION_PEPPER`, `AURA_SESSION_SECRET`
- `AURA_SPEAKER_SERVICE_URL`
- `AURA_SPEAKER_SERVICE_KEY`
- `AURA_SPEAKER_ENCRYPTION_KEY` (base64-encoded 32-byte key)
- `AURA_SPEAKER_ENCRYPTION_KEY_VERSION`

The inference service must run behind TLS and network controls. Never expose the service URL/key or encryption key in browser code. The inference service is not yet deployed or connected to the UI.

## Data persistence

The `private.speaker_templates` table stores one encrypted embedding per submitted sample. Each envelope is nonce (12 bytes) + GCM authentication tag (16 bytes) + ciphertext. The encryption key remains in the Next.js server environment; the database stores only ciphertext and a key-version label. Key rotation and deletion workflows still need implementation and tests.

The migration `add_encrypted_speaker_template_rpc` adds a service-role-only function to persist templates against a valid enrolment session. Raw audio is not stored.

## Validation gates

1. Deploy the inference service to a controlled CPU host and pin a reviewed model revision.
2. Add explicit UI consent before samples are transmitted.
3. Wire recordings to the server route and show upload/processing status.
4. Implement encrypted-template retrieval/decryption and multi-sample comparison.
5. Calibrate false-accept and false-reject thresholds with representative recordings.
6. Add anti-spoofing/liveness checks, deletion/re-enrolment, and permission management.
7. Add automated tests for service auth, session expiry, encryption, upload limits, rate limiting, and privacy.

Until all gates pass, AURA must not claim voice authentication. A valid invitation establishes only an enrolment session.
