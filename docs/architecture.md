# AURA — Architecture

**Status:** Initial proposal; provider and transport decisions remain open.  
**Target milestone:** V0.1 voice foundation.

## 1. System shape

```text
Browser / Installed PWA
  ├─ UI state and explicit microphone controls
  ├─ Audio capture and playback
  ├─ Turn-taking, interruption, reconnect UX
  └─ Short-lived real-time session
          │
          │ HTTPS: request session
          ▼
Vercel server endpoint
  ├─ Validate request and apply rate limits
  ├─ Load server-side provider secret
  ├─ Apply session-level safety/configuration
  └─ Mint short-lived, scoped credential (if supported)
          │
          │ Provider API
          ▼
Real-time voice provider
  ├─ Streaming input/output
  ├─ Speech/turn events
  └─ Session lifecycle
```

The browser should exchange audio directly with the real-time provider using a short-lived credential when the chosen provider supports this securely. Continuous audio should not be sent through ordinary serverless request/response functions by default. If the provider requires a different transport, validate its deployment and scaling characteristics before committing to it.

## 2. Proposed boundaries

### Client

Owns presentation and user-controlled audio interaction:
- Permission request after an explicit tap/click.
- Visible states: idle, requesting permission, connecting, listening, responding, reconnecting, error.
- Start, stop, and interruption controls.
- Audio device/browser capability checks.
- No provider master keys or privileged credentials.

### Server

Owns trusted operations:
- Session creation and validation.
- Provider secret access.
- Credential scope and expiry.
- Rate limiting and abuse controls.
- Server-side safety configuration that must not be trusted to the client.
- Minimal operational telemetry without conversation content by default.

### Provider adapter

Expose application-level operations rather than leaking provider SDK types throughout the UI. Initial conceptual contract:

- `createSession(input)`
- `refreshOrReconnect(session)` where supported
- `closeSession(session)`
- Normalised lifecycle and error events

The exact TypeScript interface should be written only after the provider spike confirms the required lifecycle and event model.

## 3. Quality attributes

- **Latency:** Measure connection establishment and time to first audible response; set numeric targets after measuring representative devices and networks.
- **Interruption:** User speech must be able to stop or supersede assistant output without stale audio continuing.
- **Echo:** Test acoustic echo and browser audio routing; use provider/browser-supported echo controls where available.
- **Recovery:** Handle permission denial, network loss, expired credentials, provider throttling, and unexpected disconnects distinctly.
- **Accessibility:** Keyboard-operable controls, clear status text, readable contrast, and non-audio error feedback.
- **Responsive layout:** Usable on narrow mobile screens through desktop widths.

## 4. Privacy and family safety

- No persistent audio or transcript retention by default in V0.1.
- Explain microphone use and provide an obvious stop control.
- Do not add screen, camera, location, or device-control permissions to the initial milestone.
- Do not expose unrestricted tools or external actions to the assistant.
- Validate provider retention, training use, regional processing, and age-related terms before provider selection.
- Treat model-level safety as one layer; add application-level boundaries and tests.

## 5. Provider selection gate

Evaluate at least two viable real-time voice options against the same test script and devices.

| Dimension | Evidence to collect |
|---|---|
| Browser transport | Supported real-time protocol and browser compatibility |
| Latency | Connection time and time to first audible output |
| Conversation quality | Speech recognition, naturalness, multilingual performance |
| Turn-taking | Pause handling, barge-in, cancellation, echo behaviour |
| Security | Short-lived credential mechanism and scope |
| Privacy | Retention, training use, processing region, deletion controls |
| Reliability | Rate limits, reconnect semantics, service availability |
| Cost | Input/output audio pricing and realistic family usage estimates |
| Safety | Available moderation/configuration controls and limitations |

Do not select a provider based only on a demo or headline latency claim.

## 6. Failure handling

| Failure | Expected behaviour |
|---|---|
| Microphone denied | Explain how to enable it; remain usable without voice |
| Session creation fails | Show retry; do not expose provider details or secrets |
| Credential expires | Attempt a controlled session renewal if supported |
| Network drops | Stop stale playback, show reconnecting, recover or return to idle |
| Provider throttles | Explain temporary unavailability; avoid rapid retry loops |
| User interrupts | Cancel/supersede current assistant output |
| Browser lacks capability | Show a clear compatibility message and supported fallback if available |

A failed or timed-out request must not silently trigger an additional billable operation.

## 7. Initial observability

Capture minimal, non-content operational events:
- session requested / established / closed
- connection duration
- time to first audio
- interruption count
- reconnect count and outcome
- error category and provider status
- client browser/device class at coarse granularity

Do not log raw audio, transcripts, credentials, or unnecessary identifying information.

## 8. Decisions still open

1. Real-time voice provider and model.
2. WebRTC versus WebSocket or provider-specific transport.
3. Exact session and credential lifecycle.
4. Numeric latency and reliability acceptance targets, based on baseline measurements.
5. Whether any V0.1 telemetry requires persistence and, if so, its retention period.

## 9. Reference-project lessons

AURA takes inspiration from general product and engineering patterns documented by Mark LVIII: real-time interaction, modular providers, explicit capability boundaries, interruption handling, resilience, and measured performance. AURA is an independent implementation. No reference-project source code, assets, branding, or proprietary implementation is copied.


## 10. Reference-aligned V0.1 audio path

Mark LVIII uses Google's Gemini Live API through the `google-genai` SDK. Its current source uses a single persistent Live session, streams 16 kHz mono PCM microphone audio, receives 24 kHz mono PCM model audio, and relies on server-side turn detection. AURA follows that native Live approach with the TypeScript SDK and browser WebSocket transport.

For browser safety, AURA's Vercel server route issues a short-lived, constrained ephemeral token. The browser never receives the master API key. The current prototype uses the SDK's Live connection callbacks and streams audio frames to `sendRealtimeInput`.

**Deployment restriction:** Do not expose the token-minting route to the public internet until access control and effective rate limiting are in place. Vercel deployment protection is suitable for the first private test deployment. The current scaffold includes origin validation but not production-grade authentication or distributed rate limiting.
