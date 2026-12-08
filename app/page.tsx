"use client";

import { useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality } from "@google/genai";
import Hologram from "./Hologram";

type Status = "idle" | "connecting" | "listening" | "speaking" | "error";
const MODEL = "gemini-4-live";
const SAMPLE_RATE_IN = 16_000;
const SAMPLE_RATE_OUT = 24_000;

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function pcm16ToFloat32(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
  return samples;
}
function floatToPcm16(samples: Float32Array) {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

export default function Home() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const sessionRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputContextRef = useRef<AudioContext | null>(null);
  const outputContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const playingRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef(0);
  const activeRef = useRef(false);

  const stopPlayback = () => {
    for (const node of playingRef.current) {
      try { node.stop(); } catch { /* already stopped */ }
      node.disconnect();
    }
    playingRef.current.clear();
    nextPlayTimeRef.current = outputContextRef.current?.currentTime ?? 0;
  };

  const stop = async () => {
    activeRef.current = false;
    processorRef.current?.disconnect();
    sourceRef.current?.disconnect();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    stopPlayback();
    try { sessionRef.current?.close(); } catch { /* already closed */ }
    sessionRef.current = null;
    await Promise.all([
      inputContextRef.current?.close().catch(() => undefined),
      outputContextRef.current?.close().catch(() => undefined),
    ]);
    inputContextRef.current = null;
    outputContextRef.current = null;
    streamRef.current = null;
    processorRef.current = null;
    sourceRef.current = null;
    setStatus("idle");
  };

  useEffect(() => () => {
    activeRef.current = false;
    processorRef.current?.disconnect();
    sourceRef.current?.disconnect();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    try { sessionRef.current?.close(); } catch { /* unmount cleanup */ }
    void inputContextRef.current?.close();
    void outputContextRef.current?.close();
  }, []);

  const connect = async () => {
    if (activeRef.current || status === "connecting") return;
    setError("");
    setStatus("connecting");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone access is unavailable in this browser. Use Safari or Chrome over HTTPS.");
      // Ask for microphone permission immediately after the user's tap.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const response = await fetch("/api/live-token", { method: "POST", signal: AbortSignal.timeout(15000) });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || "Could not create a secure voice session.");
      }
      const { token, model } = await response.json();
      if (!token) throw new Error("The server did not return a session token.");
      const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: "v1beta" } });
      const outputContext = new AudioContext({ sampleRate: SAMPLE_RATE_OUT });
      const inputContext = new AudioContext({ sampleRate: SAMPLE_RATE_IN });
      outputContextRef.current = outputContext;
      inputContextRef.current = inputContext;
      await Promise.all([outputContext.resume(), inputContext.resume()]);
      const connectPromise = ai.live.connect({
        model: model || MODEL,
        config: { responseModalities: [Modality.AUDIO], inputAudioTranscription: {}, outputAudioTranscription: {} },
        callbacks: {
          onopen: () => setStatus("listening"),
          onmessage: (message: any) => {
            const content = message.serverContent;
            if (!content) return;
            if (content.interrupted) { stopPlayback(); setStatus("listening"); }
            for (const part of content.modelTurn?.parts ?? []) {
              const encoded = part.inlineData?.data;
              if (!encoded) continue;
              const pcm = pcm16ToFloat32(base64ToBytes(encoded));
              const audioBuffer = outputContext.createBuffer(1, pcm.length, SAMPLE_RATE_OUT);
              audioBuffer.copyToChannel(pcm, 0);
              const audioSource = outputContext.createBufferSource();
              audioSource.buffer = audioBuffer;
              audioSource.connect(outputContext.destination);
              const startAt = Math.max(outputContext.currentTime + 0.02, nextPlayTimeRef.current);
              nextPlayTimeRef.current = startAt + audioBuffer.duration;
              playingRef.current.add(audioSource);
              audioSource.onended = () => {
                playingRef.current.delete(audioSource);
                if (playingRef.current.size === 0 && activeRef.current) setStatus("listening");
              };
              audioSource.start(startAt);
              setStatus("speaking");
            }
          },
          onerror: (event: any) => {
            const message = event?.message || "The voice connection encountered an error.";
            void stop().finally(() => { setError(message); setStatus("error"); });
          },
          onclose: () => {
            if (activeRef.current) void stop().finally(() => { setError("The voice session closed. Reconnect to try again."); setStatus("error"); });
          },
        },
      });
      // Bound the handshake so a stalled socket cannot leave the interface connecting forever.
      let connectTimer: ReturnType<typeof setTimeout> | undefined;
      const session = await Promise.race([
        connectPromise,
        new Promise<never>((_, reject) => {
          connectTimer = setTimeout(() => reject(new Error("AURA could not reach Gemini Live within 20 seconds. Check your connection and try again.")), 20000);
        }),
      ]).finally(() => { if (connectTimer) clearTimeout(connectTimer); });
      sessionRef.current = session;
      activeRef.current = true;
      const source = inputContext.createMediaStreamSource(stream);
      const processor = inputContext.createScriptProcessor(4096, 1, 1);
      sourceRef.current = source;
      processorRef.current = processor;
      processor.onaudioprocess = (event) => {
        if (!activeRef.current || !sessionRef.current) return;
        const pcm = floatToPcm16(event.inputBuffer.getChannelData(0));
        sessionRef.current.sendRealtimeInput({ audio: { data: bytesToBase64(pcm), mimeType: "audio/pcm;rate=16000" } });
      };
      source.connect(processor);
      processor.connect(inputContext.destination);
      setStatus("listening");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to start the voice session.";
      await stop();
      setError(message);
      setStatus("error");
    }
  };

  const connected = status === "listening" || status === "speaking";
  const handleInteraction = () => {
    if (status === "connecting") return;
    if (connected) void stop();
    else void connect();
  };
  const label = status === "speaking" ? "AURA IS SPEAKING" : status === "listening" ? "LISTENING · TAP TO END" : status === "connecting" ? "ESTABLISHING CONNECTION" : status === "error" ? "CONNECTION INTERRUPTED · TAP TO RETRY" : "TAP THE ENERGY FIELD TO SPEAK";

  return (
    <main className={`aura-screen state-${status}`}>
      <nav className="top-links"><a className="identity-entry" href="/identity">ENROL <span aria-hidden="true">↗</span></a><a className="maker-entry" href="/maker">MAKER CONSOLE <span aria-hidden="true">↗</span></a></nav>
      <section className="aura-stage" aria-label="AURA voice companion">
        <button className="aura-interaction" onClick={handleInteraction} disabled={status === "connecting"} aria-label={connected ? "Tap to end conversation" : "Tap the energy field to start talking"}>
          <Hologram status={status} />
        </button>
        <div className="voice-copy">
          <p className="voice-brand">A U R A</p>
          <p className="voice-state" role="status">{label}</p>
          {error && <p className="voice-error" role="alert">{error}</p>}
        </div>
      </section>
    </main>
  );
}
