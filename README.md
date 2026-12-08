# AURA

**AURA** is an original, family-friendly, voice-first AI companion.

The first milestone is intentionally narrow: make natural, low-latency voice conversation work reliably across phones, tablets, and laptops through a Progressive Web App (PWA). Identity and family profiles are being developed as a separate, isolated feature branch.

> Simple to use. Delightful to experience. Powerful underneath.

## Product principles

1. **Voice first:** Conversation should feel responsive and natural, not like a sequence of forms.
2. **Family first:** Safety, privacy, and age-appropriate behaviour are core product requirements.
3. **Reliable by design:** Handle interruptions, reconnects, timeouts, and provider failures explicitly.
4. **Secure by default:** Never expose provider secrets in the browser; issue short-lived, narrowly scoped credentials.
5. **Provider independent:** Keep provider-specific code behind replaceable interfaces.
6. **Original work:** AURA is independently implemented and designed.
7. **Earn complexity:** Add memory, profiles, tools, avatars, and visual experiences only when the core experience justifies them.

## Current implementation

- Next.js, React and TypeScript PWA shell.
- Gemini Live voice session endpoint using a short-lived provider token.
- Separate feature/voice-identity-enrollment branch for identity work.
- Dedicated Supabase project: aura-identity (Mumbai, PostgreSQL 17).
- Private identity schema with RLS-enabled tables and server-only access.
- Maker invitation API, passcode enrolment API, and resumable enrolment session APIs are implemented on the feature branch.

## Voice identity status

The identity branch includes:
- Maker invitation issuance, protected by a server-side Maker secret.
- HMAC-digested invitation codes; plaintext codes are returned once only.
- Invitation expiry and use limits.
- Atomic invitation consumption and an hourly hashed-source attempt limit.
- Short-lived, opaque enrolment session cookies; only token digests are stored.
- Durable identity and four-stage enrolment progress.
- Separate identity and profile-permission records.
- No raw audio persistence.

**Not yet implemented:** microphone recording in the enrolment flow, audio quality analysis, speaker embedding generation, embedding encryption/key management, speaker matching, anti-spoofing/liveness checks, Maker UI, and complete family permission management. Stage progression is not proof of voice enrolment or identity.

## Environment variables

Copy .env.example to .env.local. The Supabase secret key, invitation pepper, session secret, and Maker secret must exist only in server-side environment configuration (for example, Vercel project environment variables). Never use a NEXT_PUBLIC_ prefix for these values and never commit real secrets.

Generate three independent high-entropy secrets for AURA_INVITATION_PEPPER, AURA_SESSION_SECRET, and AURA_MAKER_SECRET.

Use the Supabase project URL and a modern Supabase secret key for AURA_SUPABASE_URL and AURA_SUPABASE_SECRET_KEY. The secret key bypasses RLS and must never be exposed to the browser.

The identity endpoints are not operational until these server environment variables are configured. No credentials are committed to this repository.

## Cost guardrails

- Keep Supabase on the free tier.
- Do not enable paid add-ons, paid compute upgrades, or paid branches without explicit approval.
- Avoid storing raw voice recordings.
- Verify current quotas and usage before enabling additional services.

## Security and privacy baseline

- No API keys or privileged credentials in client bundles, source control, or browser storage.
- Request microphone access only after an explicit user action.
- Show when the microphone/session is active and provide an obvious stop control.
- Do not persist raw audio or transcripts by default.
- Treat voice matching as probabilistic and distinct from authentication.
- Require separate step-up authentication for sensitive Maker actions.

## Repository conventions

- Keep changes small and reviewable.
- Record meaningful architecture decisions.
- Add tests for session lifecycle, error handling, safety boundaries, and provider adapters.
- Never commit secrets, personal conversation data, or raw family recordings.
