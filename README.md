# AURA

**AURA** is an original, family-friendly, voice-first AI companion.

The first milestone is intentionally narrow: make natural, low-latency voice conversation work reliably across phones, tablets, and laptops through a Progressive Web App (PWA). We will expand only after that foundation is dependable.

> Simple to use. Delightful to experience. Powerful underneath.

## Product principles

1. **Voice first:** Conversation should feel responsive and natural, not like a sequence of forms.
2. **Family first:** Safety, privacy, and age-appropriate behaviour are core product requirements.
3. **Reliable by design:** Handle interruptions, reconnects, timeouts, and provider failures explicitly.
4. **Secure by default:** Never expose provider secrets in the browser; issue short-lived session credentials where supported.
5. **Provider independent:** Keep provider-specific code behind replaceable interfaces.
6. **Original work:** AURA may learn from public product patterns, but its code, design, identity, and assets are independently created.
7. **Earn complexity:** Add memory, profiles, tools, avatars, and visual experiences only when the core experience justifies them.

## V0.1 — Voice foundation

### In scope

- Responsive installable PWA.
- Explicit microphone permission and clear connection state.
- Real-time voice conversation with streaming audio.
- Natural turn-taking and user interruption.
- Graceful session recovery and useful error states.
- Family-safe assistant behaviour.
- Basic operational metrics for connection time, time to first audio, interruptions, failures, and reconnects.

### Out of scope

- Desktop or device control.
- Screen or webcam monitoring.
- Autonomous background agents.
- Persistent conversation memory or family profiles.
- Complex avatar, 3D environment, or visual effects.
- Unreviewed third-party actions.

## Architecture direction

- **Web application:** Next.js, React, TypeScript, and Tailwind CSS.
- **Hosting:** Vercel.
- **Voice:** Select a real-time provider after a documented latency, quality, safety, privacy, and cost evaluation.
- **Server boundary:** Server-side session creation and policy enforcement; provider secrets remain server-side.
- **Client audio:** Connect directly to the provider only through an approved, short-lived credential flow. Do not proxy continuous audio through ordinary serverless request handlers unless the selected provider/transport requires a dedicated supported design.
- **Persistence:** No persistent conversation storage by default in V0.1.
- **Provider seam:** A small application-owned interface separates conversation/session lifecycle from provider SDK details.

See [docs/architecture.md](docs/architecture.md) for the initial architecture decisions and open questions.

## Development approach

1. Validate the provider and browser audio path with a minimal technical spike.
2. Establish the PWA shell and secure session endpoint.
3. Implement streaming voice, turn-taking, interruption, and recovery.
4. Add safety rules, observability, and automated tests.
5. Run a cross-device family trial before expanding scope.

## Security and privacy baseline

- No API keys or privileged credentials in client bundles, source control, or browser storage.
- Use server-managed secrets and short-lived, narrowly scoped client credentials.
- Request microphone access only after an explicit user action.
- Show when the microphone/session is active and provide an obvious stop control.
- Do not persist raw audio or transcripts by default.
- Document provider data handling, retention, and regional processing before selecting a provider.
- Treat child safety as a product requirement, not merely a prompt instruction.

## Repository conventions

- Keep changes small and reviewable.
- Record meaningful architecture decisions.
- Add tests for session lifecycle, error handling, safety boundaries, and provider adapters.
- Never commit secrets, personal conversation data, or raw family recordings.

## Status

The repository currently contains the initial product brief and architecture direction. Application implementation has not yet started.
