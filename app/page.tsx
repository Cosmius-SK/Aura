"use client";

import { useEffect, useRef, useState } from "react";
import { GoogleGenAI, Modality } from "@google/genai";

type Status = "idle" | "connecting" | "listening" | "speaking" | "error";

const MODEL = "gemini-4-live";
const SAMPLE_RATE_IN = 16_000;
const SAMPLE_RATE_OUT = 24_000;

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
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
  const [transcript, setTranscript] = useState("Tap the microphone and say hello.");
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
    try { sessionRef.current?.close(); } catch { /* session already closed */ }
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
    try { sessionRef.current?.close(); } catch { /* ignore unmount cleanup */ }
    void inputContextRef.current?.close();
    void outputContextRef.current?.close();
  }, []);

  const connect = async () => {
    if (activeRef.current || status === "connecting") return;
    setError("");
    setStatus("connecting");
    setTranscript("Connecting to AURA…");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone access is not available in this browser. Use a secure HTTPS connection.");
      }

      const response = await fetch("/api/live-token", { method: "POST" });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || "Could not create a secure voice session.");
      }
      const { token, model } = await response.json();
      if (!token) throw new Error("The server did not return a session token.");

      const ai = new GoogleGenAI({
        apiKey: token,
        httpOptions: { apiVersion: "v1beta" },
      });

      const outputContext = new AudioContext({ sampleRate: SAMPLE_RATE_OUT });
      const inputContext = new AudioContext({ sampleRate: SAMPLE_RATE_IN });
      outputContextRef.current = outputContext;
      inputContextRef.current = inputContext;
      await Promise.all([outputContext.resume(), inputContext.resume()]);

      const session = await ai.live.connect({
        model: model || MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            setStatus("listening");
            setTranscript("Listening…");
          },
          onmessage: (message: any) => {
            const content = message.serverContent;
            if (!content) return;

            if (content.interrupted) {
              stopPlayback();
              setStatus("listening");
            }

            if (content.inputTranscription?.text) {
              setTranscript((current) => current + "\nYou: " + content.inputTranscription.text);
            }
            if (content.outputTranscription?.text) {
              setTranscript((current) => current + "\nAURA: " + content.outputTranscription.text);
            }

            const parts = content.modelTurn?.parts ?? [];
            for (const part of parts) {
              const encoded = part.inlineData?.data;
              if (!encoded) continue;
              const pcm = pcm16ToFloat32(base64ToBytes(encoded));
              const audioBuffer = outputContext.createBuffer(1, pcm.length, SAMPLE_RATE_OUT);
              audioBuffer.copyToChannel(pcm, 0);
              const source = outputContext.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(outputContext.destination);
              const startAt = Math.max(outputContext.currentTime + 0.02, nextPlayTimeRef.current);
              nextPlayTimeRef.current = startAt + audioBuffer.duration;
              playingRef.current.add(source);
              source.onended = () => {
                playingRef.current.delete(source);
                if (playingRef.current.size === 0 && activeRef.current) setStatus("listening");
              };
              source.start(startAt);
              setStatus("speaking");
            }
          },
          onerror: (event: any) => {
            const message = event?.message || "The voice connection encountered an error.";
            void stop().finally(() => {
              setError(message);
              setStatus("error");
            });
          },
          onclose: () => {
            if (activeRef.current) {
              void stop().finally(() => {
                setError("The voice session closed. Reconnect to try again.");
                setStatus("error");
              });
            }
          },
        },
      });
      sessionRef.current = session;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      activeRef.current = true;

      const source = inputContext.createMediaStreamSource(stream);
      const processor = inputContext.createScriptProcessor(4096, 1, 1);
      sourceRef.current = source;
      processorRef.current = processor;
      processor.onaudioprocess = (event) => {
        if (!activeRef.current || !sessionRef.current) return;
        const input = event.inputBuffer.getChannelData(0);
        const pcm = floatToPcm16(input);
        sessionRef.current.sendRealtimeInput({
          audio: { data: bytesToBase64(pcm), mimeType: "audio/pcm;rate=16000" },
        });
      };
      source.connect(processor);
      processor.connect(inputContext.destination);
      setStatus("listening");
      setTranscript("Connected. Say hello!");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to start the voice session.";
      setError(message);
      setStatus("error");
      await stop();
      setStatus("error");
    }
  };

  const connected = status === "listening" || status === "speaking";

  return (
    <main className="shell">
      <header className="topbar">
        <div className="wordmark"><span className="mark">A</span><span>AURA</span></div>
        <span className="version">VOICE LAB · 0.1</span>
      </header>

      <section className="hero">
        <p className="eyebrow">A FAMILY VOICE COMPANION</p>
        <h1>Talk naturally.<br /><span>Explore endlessly.</span></h1>
        <p className="intro">AURA is finding its voice. This first experiment focuses on one thing: a natural, responsive conversation.</p>

        <div className={`orb-wrap state-${status}`} aria-hidden="true">
          <div className="orb-ring ring-one" />
          <div className="orb-ring ring-two" />
          <div className="orb"><span>A</span></div>
          <div className="orb-glow" />
        </div>

        <p className="status" role="status">{status === "idle" ? "READY WHEN YOU ARE" : status === "connecting" ? "CONNECTING…" : status === "listening" ? "LISTENING" : status === "speaking" ? "AURA IS SPEAKING" : "CONNECTION ISSUE"}</p>

        <div className="controls">
          {connected ? (
            <button className="stop-button" onClick={() => void stop()} aria-label="Stop voice session"><span className="stop-icon" /> Stop conversation</button>
          ) : (
            <button className="connect-button" onClick={() => void connect()} disabled={status === "connecting"}>
              <span className="mic-icon">●</span>{status === "connecting" ? "Connecting…" : "Start talking"}
            </button>
          )}
        </div>

        {error && <p className="error" role="alert">{error}</p>}
        <div className="transcript" aria-live="polite">
          <div className="transcript-label">SESSION ACTIVITY</div>
          <p>{transcript}</p>
        </div>
      </section>
      <footer>Microphone access starts only when you choose to connect. Audio is not stored by this prototype.</footer>
    </main>
  );
}
