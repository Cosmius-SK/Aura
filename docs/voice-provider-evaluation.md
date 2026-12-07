# AURA — Voice Provider Evaluation

**Status:** Initial research; hands-on browser/device benchmark still required.  
**Decision:** Use OpenAI Realtime API over WebRTC as the first V0.1 technical-spike candidate. Do not treat this as a permanent provider lock-in.

## 1. Evaluation outcome

OpenAI Realtime is the recommended first prototype because its current official browser guidance explicitly supports speech-to-speech voice agents, WebRTC, barge-in, natural turn-taking, and short-lived client secrets. The browser can carry audio over WebRTC while the Vercel backend creates the session or ephemeral credential.

Relevant official documentation:
- Realtime API getting started: https://developers.openai.com/api/docs/guides/realtime
- WebRTC connection guide: https://developers.openai.com/api/docs/guides/voice-webrtc
- Client secret API: https://developers.openai.com/api/reference/resources/realtime/subresources/client_secrets/methods/create
- Voice agent quickstart: https://openai.github.io/openai-agents-js/guides/voice-agents/quickstart/

The official quickstart currently demonstrates `gpt-realtime-2.1`. Confirm model availability, account access, pricing, and terms before implementation or production use.

## 2. Alternatives worth testing

### Google Gemini Live

Gemini Live is a credible alternative for native real-time audio conversations. Its ephemeral-token documentation describes short-lived client credentials for direct client access, but the documentation surfaced in the initial research marks that feature as Preview. Verify current model, browser transport, token constraints, and availability directly before building an adapter.

Documentation: https://ai.google.dev/gemini-api/docs/live-api

### Vercel AI SDK realtime

Vercel AI SDK 7 documents provider-agnostic realtime support and AI Gateway integration. The relevant realtime APIs are described as experimental. This may be useful later for normalization and observability, but AURA should not make an experimental abstraction a hard dependency before the direct provider path is validated.

Documentation:
- https://vercel.com/blog/ai-sdk-7
- https://vercel.com/changelog/realtime-voice-speech-and-transcription-now-supported-on-ai-gateway

## 3. Proposed first technical spike

Build a deliberately small browser test page and server endpoint:

1. User explicitly taps Connect.
2. Browser requests microphone access.
3. Browser asks the Vercel server for a session credential.
4. Server uses its environment-held provider key to create a short-lived Realtime client secret with a constrained session configuration.
5. Browser establishes a WebRTC session using the short-lived credential.
6. Browser renders connection/listening/responding states and supports interruption.
7. User can stop the session; peer connection and microphone tracks are closed.

Do not put a standard provider API key in browser code, local storage, query strings, or source control. Add rate limiting and request validation to the session endpoint before exposing it publicly.

## 4. Benchmark plan

Run the same scripted conversations on at least:
- iPhone Safari (PWA/browser)
- Android Chrome
- Desktop Chrome or Edge

Test cases:
1. Simple greeting and short factual question.
2. User pauses mid-sentence, then continues.
3. User interrupts the assistant while it is speaking.
4. Background noise and ordinary household acoustics.
5. English conversation.
6. Hindi conversation.
7. Mixed English/Hindi conversation.
8. Network interruption and recovery.
9. Permission denied, then permission granted.
10. Session expiration or provider error.

Record:
- Time from Connect tap to session ready.
- Time from end-of-user-turn to first audible assistant audio.
- Interrupt-to-audio-stop time.
- Reconnect success and duration.
- User-rated naturalness and comprehension.
- Error categories and approximate cost per minute/session.

Do not invent pass thresholds before collecting a baseline. Set numeric acceptance targets after the first measured runs.

## 5. Privacy and safety gates

Before a family trial:
- Review provider retention, training use, regional processing, and applicable age-related terms.
- Keep the provider master key server-side.
- Use short-lived credentials and restrictive session configuration.
- Avoid storing audio or transcripts by default.
- Display microphone/session state and provide a clear stop control.
- Do not expose tools, web search, device control, or external actions in this spike.

## 6. Decision to revisit

After the OpenAI prototype works, compare at least one alternative using the same devices and test script. Keep the application-level provider seam, but do not build speculative multi-provider complexity before there is a second validated implementation.
