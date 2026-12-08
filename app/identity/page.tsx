"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import "./identity.css";

type Stage = "passcode" | "name" | "words" | "phrases" | "sentences" | "paragraph" | "review";
const stages: { id: Exclude<Stage, "passcode" | "name" | "review">; title: string; detail: string; prompt: string[] }[] = [
  { id: "words", title: "Structured words", detail: "Start with individual sounds and common word patterns.", prompt: ["Morning", "Silver", "Window", "Remember", "Technology", "Beautiful"] },
  { id: "phrases", title: "Short phrases", detail: "Read each phrase in your everyday speaking voice.", prompt: ["Good morning, AURA.", "How are you doing today?", "Let’s try something different.", "I’ll be back in a little while."] },
  { id: "sentences", title: "Longer sentences", detail: "Use a natural pace. Pause where you normally would.", prompt: ["I enjoy learning new things and exploring how technology can make everyday life easier.", "When I have a little free time, I like to spend it with the people who matter most to me."] },
  { id: "paragraph", title: "Natural paragraph", detail: "Read this passage naturally, without trying to imitate a particular accent or style.", prompt: ["Every voice has its own rhythm. Some words come quickly, while others take a little more time. I want AURA to learn the way I naturally speak, including my pauses, emphasis and everyday expression. The goal is to make our conversations feel comfortable and familiar, while keeping my voice information private and secure."] },
];
const order = stages.map((item) => item.id);
const apiError = "The identity service is unavailable. Check the server configuration and try again.";

export default function IdentityEnrollmentPage() {
  const [stage, setStage] = useState<Stage>("passcode");
  const [passcode, setPasscode] = useState("");
  const [name, setName] = useState("");
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);
  const [notice, setNotice] = useState("Invitation codes are issued by the Maker. Your passcode is never stored in the browser or database.");
  const [error, setError] = useState("");
  const [recordings, setRecordings] = useState<Record<string, string>>({});
  const [recordingKey, setRecordingKey] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const activeStage = stages.find((item) => item.id === stage);
  const progress = useMemo(() => {
    const index = order.indexOf(stage as (typeof order)[number]);
    return index < 0 ? 0 : Math.round(((index + 1) / order.length) * 100);
  }, [stage]);

  useEffect(() => {
    return () => {
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      Object.values(recordings).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [recordings]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/identity/enrollment", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((data) => {
        if (cancelled || !data?.ok) return;
        const current = data.enrollment?.current_stage as Stage;
        if (order.includes(current as (typeof order)[number])) setStage(current);
        setName(data.identity?.display_name ?? "");
        setSessionActive(true);
        setNotice("Your enrolment session was restored. You can continue from the saved stage.");
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  async function recordPrompt(key: string) {
    if (recordingKey) return;
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("Audio recording is not supported in this browser. Try the latest Safari or Chrome over HTTPS.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      streamRef.current = stream;
      chunksRef.current = [];
      const preferred = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, preferred ? { mimeType: preferred } : undefined);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size) {
          const url = URL.createObjectURL(blob);
          setRecordings((previous) => {
            const old = previous[key];
            if (old) URL.revokeObjectURL(old);
            return { ...previous, [key]: url };
          });
        }
        stream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        if (recorderRef.current === recorder) recorderRef.current = null;
        setRecordingKey(null);
      };
      recorder.start();
      setRecordingKey(key);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record audio.");
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  async function startEnrollment() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/identity/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode, displayName: name }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || apiError);
      setSessionActive(true);
      setPasscode("");
      setStage("words");
      setNotice("Invitation accepted. Your enrolment session is saved. Voice recording and speaker verification are not yet connected.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : apiError);
    } finally {
      setBusy(false);
    }
  }

  async function saveProgress(nextStage: Exclude<Stage, "passcode" | "name" | "review">, action: "begin" | "pause" | "resume") {
    if (!sessionActive) {
      setStage(nextStage);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/identity/enrollment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: nextStage, action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || apiError);
      setStage(nextStage);
      setPaused(action === "pause");
      setNotice(action === "pause" ? "Your enrolment has been paused. Your current stage is saved." : "Your enrolment stage has been saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : apiError);
    } finally {
      setBusy(false);
    }
  }

  function continueStage() {
    const index = order.indexOf(stage as (typeof order)[number]);
    if (index < 0) return;
    if (index === order.length - 1) {
      setStage("review");
      return;
    }
    void saveProgress(order[index + 1], "begin");
  }

  return (
    <main className="identity-screen">
      <section className="identity-panel">
        <a className="identity-back" href="/">← AURA voice companion</a>
        <div className="identity-kicker">AURA · FAMILY IDENTITY</div>
        <h1>Let’s get to know your voice.</h1>
        <p className="identity-intro">AURA uses a guided enrolment process to prepare a personal voice profile. You can pause and continue later.</p>

        <div className="identity-progress" aria-label={`Enrolment progress ${progress}%`}>
          <div><span>VOICE ENROLMENT</span><strong>{progress}%</strong></div>
          <div className="identity-track"><span style={{ width: `${progress}%` }} /></div>
        </div>

        {stage === "passcode" && <div className="identity-card">
          <span className="identity-step">FIRST · ACCESS</span>
          <h2>Do you have a passcode?</h2>
          <p>AURA needs the invitation passcode provided by the Maker before starting an enrolment.</p>
          <label htmlFor="invite-code">Invitation passcode</label>
          <input id="invite-code" type="password" autoComplete="one-time-code" value={passcode} onChange={(event) => setPasscode(event.target.value)} placeholder="Enter your passcode" />
          <button className="identity-primary" disabled={!passcode.trim() || busy} onClick={() => setStage("name")}>Continue</button>
          <p className="identity-note">The passcode is sent only to the server for validation. It is not saved in browser storage.</p>
        </div>}

        {stage === "name" && <div className="identity-card">
          <span className="identity-step">SECOND · YOUR NAME</span>
          <h2>What should AURA call you?</h2>
          <label htmlFor="display-name">Preferred name</label>
          <input id="display-name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Your preferred name" />
          <button className="identity-primary" disabled={!name.trim() || !passcode.trim() || busy} onClick={() => void startEnrollment()}>{busy ? "Validating…" : "Validate and start enrolment"}</button>
          <p className="identity-note">A valid Maker invitation is required. Failed attempts are rate-limited.</p>
        </div>}

        {activeStage && <div className="identity-card">
          <span className="identity-step">VOICE ENROLMENT · {order.indexOf(stage as (typeof order)[number]) + 1} OF 4</span>
          <h2>{activeStage.title}</h2>
          <p>{activeStage.detail}</p>
          <div className="identity-prompts">{activeStage.prompt.map((prompt, index) => {
            const key = `${stage}:${index}`;
            const url = recordings[key];
            return <div className="identity-prompt identity-recording" key={prompt}>
              <div className="identity-prompt-copy"><span>{String(index + 1).padStart(2, "0")}</span><p>{prompt}</p></div>
              <div className="identity-recording-actions">
                {recordingKey === key
                  ? <button className="identity-secondary" onClick={stopRecording}>Stop recording</button>
                  : <button className="identity-secondary" disabled={!!recordingKey || busy} onClick={() => void recordPrompt(key)}>{url ? "Record again" : "Record"}</button>}
                {url && <audio controls preload="none" src={url} />}
                {url && <span className="identity-recorded">RECORDED</span>}
              </div>
            </div>;
          })}</div>
          <p className="identity-note">{activeStage.prompt.filter((_, index) => recordings[`${stage}:${index}`]).length} of {activeStage.prompt.length} recordings captured on this device.</p>
          <div className="identity-actions">
            <button className="identity-secondary" disabled={busy || !sessionActive} onClick={() => void saveProgress(stage as (typeof order)[number], "pause")}>Pause and save</button>
            <button className="identity-primary" disabled={busy || recordingKey !== null || activeStage.prompt.some((_, index) => !recordings[`${stage}:${index}`])} onClick={continueStage}>{busy ? "Saving…" : stage === "paragraph" ? "Review enrolment" : "Continue to next stage"}</button>
          </div>
          {paused && <p className="identity-note">Paused. Return to this page to resume your saved stage.</p>}
          <p className="identity-note">Recordings are held temporarily in this page only. They are not uploaded or saved to your profile; refreshing or leaving this page clears them. Voiceprint generation and speaker verification are not yet connected.</p>
        </div>}

        {stage === "review" && <div className="identity-card">
          <span className="identity-step">VOICE ENROLMENT · REVIEW</span>
          <h2>Reading stages visited</h2>
          <p>{name ? `Thanks, ${name}.` : "Thanks for exploring the enrolment flow."} Your progress is saved. AURA still needs to capture real speech and validate audio quality and speaker consistency before a voice profile can be created.</p>
          <div className="identity-prompts">{order.map((item) => <div className="identity-prompt" key={item}><span>•</span>{stages.find((entry) => entry.id === item)?.title}</div>)}</div>
          <p className="identity-note">No voiceprint has been created. Speaker verification and encrypted template storage remain disabled until the model and key-management path are validated.</p>
          <button className="identity-secondary" onClick={() => void saveProgress("words", "resume")}>Resume from first stage</button>
        </div>}

        {error && <div className="identity-notice" role="alert">{error}</div>}
        <div className="identity-notice" role="status">{notice}</div>
        <div className="identity-footer">Your voice is personal. AURA should only retain the minimum information needed to recognise you, with clear controls to pause, re-enrol or delete your profile.</div>
      </section>
    </main>
  );
}
