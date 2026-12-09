"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import "./identity.css";

type Stage = "passcode" | "name" | "words" | "phrases" | "sentences" | "paragraph" | "review";
type RecordingQuality = { duration: number; rms: number; clipped: number; valid: boolean; message: string };
async function inspectRecording(blob: Blob): Promise<RecordingQuality> {
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer());
    let energy = 0, clipped = 0, count = 0;
    for (let channel = 0; channel < audio.numberOfChannels; channel++) {
      const samples = audio.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) {
        energy += samples[i] * samples[i];
        if (Math.abs(samples[i]) >= 0.995) clipped++;
        count++;
      }
    }
    const rms = Math.sqrt(energy / Math.max(count, 1));
    const clipping = clipped / Math.max(count, 1);
    const valid = audio.duration >= 1.0 && rms >= 0.006 && clipping <= 0.08;
    const message = audio.duration < 1.0 ? "Too short — speak naturally for at least one second and record again." :
      rms < 0.006 ? "Very low audio level — move closer to the microphone." :
      clipping > 0.08 ? "Audio distortion detected — reduce the input level." :
      "Basic audio checks passed.";
    return { duration: audio.duration, rms, clipped: clipping, valid, message };
  } finally {
    await context.close();
  }
}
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
  const [recordingQuality, setRecordingQuality] = useState<Record<string, RecordingQuality>>({});
  const [recordingKey, setRecordingKey] = useState<string | null>(null);
  const [speakerConsent, setSpeakerConsent] = useState(false);
  const [speakerUploads, setSpeakerUploads] = useState<Record<string, "processing" | "saved" | "unavailable" | "failed" | "not-sent">>({});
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
    };
  }, []);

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
          void inspectRecording(blob).then(async (quality) => {
            setRecordingQuality((previous) => ({ ...previous, [key]: quality }));
            if (!quality.valid) {
              setSpeakerUploads((previous) => ({ ...previous, [key]: "not-sent" }));
              return;
            }
            if (!speakerConsent) {
              setSpeakerUploads((previous) => ({ ...previous, [key]: "not-sent" }));
              return;
            }
            setSpeakerUploads((previous) => ({ ...previous, [key]: "processing" }));
            try {
              const form = new FormData();
              form.append("audio", blob, "aura-enrollment-sample.webm");
              form.append("stage", key.split(":")[0]);
              const response = await fetch("/api/identity/speaker-samples", { method: "POST", body: form });
              if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                if (response.status === 503) {
                  setSpeakerUploads((previous) => ({ ...previous, [key]: "unavailable" }));
                  setNotice(data.error || "Speaker analysis is not available yet. Your recording passed basic audio checks and can be kept for this session.");
                  return;
                }
                throw new Error(data.error || "Speaker processing failed.");
              }
              setSpeakerUploads((previous) => ({ ...previous, [key]: "saved" }));
            } catch (cause) {
              setSpeakerUploads((previous) => ({ ...previous, [key]: "failed" }));
              setError(cause instanceof Error ? cause.message : "Speaker processing failed.");
            }
          }).catch(() => {
            setRecordingQuality((previous) => ({ ...previous, [key]: { duration: 0, rms: 0, clipped: 0, valid: false, message: "Could not inspect audio. Please record again." } }));
            setSpeakerUploads((previous) => ({ ...previous, [key]: "failed" }));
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
          <label className="identity-consent">
            <input type="checkbox" checked={speakerConsent} onChange={(event) => setSpeakerConsent(event.target.checked)} />
            <span>I consent to sending each recording to AURA’s speaker-recognition service to create an encrypted voice template. If the service is unavailable, the recording remains temporary in this page and is not uploaded.</span>
          </label>
          <div className="identity-prompts">{activeStage.prompt.map((prompt, index) => {
            const key = `${stage}:${index}`;
            const url = recordings[key];
            const quality = recordingQuality[key];
            return <div className="identity-prompt identity-recording" key={prompt}>
              <div className="identity-prompt-copy"><span>{String(index + 1).padStart(2, "0")}</span><p>{prompt}</p></div>
              <div className="identity-recording-actions">
                {recordingKey === key
                  ? <button className="identity-secondary" onClick={stopRecording}>Stop recording</button>
                  : <button className="identity-secondary" disabled={!!recordingKey || busy || !speakerConsent} onClick={() => void recordPrompt(key)}>{url ? "Record again" : "Record"}</button>}
                {url && <audio controls preload="none" src={url} />}
                {url && quality && <span className={quality.valid ? "identity-recorded" : "identity-quality-warning"}>{quality.valid ? "CHECKED" : "RETAKE"} · {quality.duration.toFixed(1)}s</span>}
                {url && quality && <span className="identity-quality-copy">{quality.message}</span>}
                {url && quality?.valid && <span className="identity-quality-copy">{speakerUploads[key] === "processing" ? "Sending securely for speaker analysis…" : speakerUploads[key] === "saved" ? "Encrypted speaker sample saved" : speakerUploads[key] === "unavailable" ? "Speaker analysis unavailable — recording passed basic checks" : speakerUploads[key] === "failed" ? "Speaker analysis could not process this sample — retry when service is available" : "Speaker analysis not submitted"}</span>}
                {url && !quality && <span className="identity-quality-copy">Checking audio…</span>}
              </div>
            </div>;
          })}</div>
          <p className="identity-note">{activeStage.prompt.filter((_, index) => recordings[`${stage}:${index}`] && recordingQuality[`${stage}:${index}`]?.valid).length} of {activeStage.prompt.length} recordings passed basic audio checks.</p>
          <p className="identity-analysis-notice">Speaker analysis is currently optional for stage progression. You can continue after the basic audio checks pass, but voice identity enrolment remains incomplete until every required sample is analysed and securely saved.</p>
          <div className="identity-actions">
            <button className="identity-secondary" disabled={busy || !sessionActive} onClick={() => void saveProgress(stage as (typeof order)[number], "pause")}>Pause and save</button>
            <button className="identity-primary" disabled={busy || recordingKey !== null || activeStage.prompt.some((_, index) => !recordings[`${stage}:${index}`] || !recordingQuality[`${stage}:${index}`]?.valid)} onClick={continueStage}>{busy ? "Saving…" : stage === "paragraph" ? "Review enrolment" : "Continue to next stage"}</button>
          </div>
          {paused && <p className="identity-note">Paused. Return to this page to resume your saved stage.</p>}
          <p className="identity-note">Raw recordings are held temporarily in this page and sent only after your consent. AURA does not retain the audio; only encrypted speaker embeddings are saved. Refreshing or leaving clears the local recordings. Automatic identity matching remains disabled until verification is calibrated.</p>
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
