# AURA — Voice Provider Evaluation

**Status:** Reference-aligned first implementation decision. Device benchmark pending.  
**Decision:** Follow Mark LVIII's Gemini Live architecture for the first working voice prototype. Use the current supported Gemini Live model rather than pinning the reference repository's older model ID.

## 1. What the reference actually does

The current Mark LVIII source uses:
- Google Gemini Live API for its primary conversation.
- Google's `google-genai` Python SDK.
- A persistent bidirectional Live session.
- Native audio streaming rather than a separate speech-to-text → LLM → text-to-speech chain.
- 16 kHz mono PCM input and 24 kHz PCM output.
- Server-side turn detection, streamed audio responses, and interruption handling.
- A current model constant in `main.py` of `models/gemini-3.1-flash-live-preview` at the time inspected.

Its optional provider pipeline is a separate alternative, not the default conversation engine. The README and source also describe local/hosted STT, LLM, and TTS engines. AURA will not implement that fallback pipeline in V0.1.

Reference files:
- https://github.com/FatihMakes/Mark-LVIII/blob/main/main.py
- https://github.com/FatihMakes/Mark-LVIII/blob/main/core/gemini.py
- https://github.com/FatihMakes/Mark-LVIII/blob/main/readme.md

## 2. AURA's implementation choice

**Use Gemini Live API + `@google/genai` in TypeScript.**

This follows the same native Live API path, adapted for a browser PWA and Vercel:
- Browser captures microphone audio after explicit user action.
- Vercel server creates a narrowly constrained, short-lived Gemini ephemeral token.
- Browser uses that token to establish the Gemini Live WebSocket session directly.
- Browser streams microphone audio and plays streamed model audio.
- Browser handles transcript events, interruption, stop, and connection status.

This avoids relaying continuous audio through a Vercel Function. Google's Live API documentation describes WebSocket client-to-server integration and recommends ephemeral tokens for client-side access. Verify exact API version and token support against the current SDK/docs when implementing.

Current official implementation references:
- Gemini Live API overview: https://ai.google.dev/gemini-api/docs/live
- Gemini Live API ephemeral tokens: https://ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens
- Official Gemini Live API developer skill and SDK examples: https://github.com/google-gemini/gemini-skills/tree/main/skills/gemini-live-api-dev
- Official browser/WebSocket example: https://github.com/google-gemini/gemini-live-api-examples

## 3. Model selection

The reference source currently names `gemini-3.1-flash-live-preview`. Google's current developer guidance identifies `gemini-4-live` as the current Live model and lists the older 3.1/3.8 Live models as legacy.

For AURA:
- First candidate: `gemini-4-live`, fast default mode.
- Compatibility fallback: choose only after verifying current model availability and supported config.
- Do not blindly copy the reference's older model string.
- Record the model ID and API version in one server-owned configuration module.

Model availability and pricing must be confirmed for the actual Google project before a family trial.

## 4. Why native Live rather than a local STT/LLM/TTS chain

The reference's own README explains the trade-off: native Live combines input audio, model response, output audio, and server turn detection in one session. A separated pipeline has multiple serial stages and typically costs more latency; it may be useful later for offline operation or provider flexibility, but it is not our first-success path.

We will first prove one continuous native Live conversation. No fallback pipeline, tools, camera, screen, desktop actions, or avatar in this milestone.

## 5. V0.1 technical spike

1. User explicitly taps Connect.
2. Browser requests microphone permission.
3. Browser calls a Vercel route to request an ephemeral token.
4. Server uses `GEMINI_API_KEY` from server-only environment configuration to mint a short-lived token with fixed model and constrained session config.
5. Browser creates a `GoogleGenAI` client using the ephemeral token and the API version required by the current token/Live endpoint.
6. Browser connects to Gemini Live over WebSocket.
7. Browser streams 16 kHz mono PCM audio; receives and plays 24 kHz mono PCM audio.
8. Browser processes all audio parts and transcript events in each server message.
9. On an interruption event, immediately stop playback and clear queued audio.
10. On stop or failure, close the session and release microphone/audio resources.

The token endpoint must not accept arbitrary model names, system instructions, or provider settings from the browser. Validate origin/request shape and apply rate limits before public exposure.

## 6. Benchmark plan

Run the same scripted conversations on:
- iPhone Safari (PWA/browser)
- Android Chrome
- Desktop Chrome or Edge

Test:
1. Greeting and short factual question.
2. Mid-sentence pause and continuation.
3. User interruption while the assistant is speaking.
4. Ordinary household background noise.
5. English.
6. Hindi.
7. Mixed English/Hindi.
8. Network interruption and recovery.
9. Permission denied, then granted.
10. Session expiry and provider error.

Record connection time, time from end-of-user-turn to first audible response, interruption stop time, reconnect result, comprehension/naturalness, error categories, and approximate cost.

Set numeric acceptance targets only after measuring the first baseline.

## 7. Privacy and safety gates

- Provider master key stays server-side.
- Ephemeral token is short-lived, scoped, and never persisted by the client.
- Microphone access begins only after explicit user action.
- Show clear microphone/session status and a visible stop control.
- No persistent audio or transcript storage by default.
- Review Google's data handling, retention, regional processing, pricing, and age-related terms before family trial.
- No external tools, web search, device control, camera, or screen sharing in this spike.

## 8. Decision to revisit

After the Gemini Live prototype works, compare another provider only if measurements show a meaningful reason. Keep provider-specific code behind a narrow application seam, but do not add a second implementation before the first succeeds.
