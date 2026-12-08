"use client";

import { useMemo, useState } from "react";
import "./identity.css";

type Stage = "passcode" | "name" | "words" | "phrases" | "sentences" | "paragraph" | "review";
const stages: { id: Stage; title: string; detail: string; prompt: string[] }[] = [
  { id: "words", title: "Structured words", detail: "Start with individual sounds and common word patterns.", prompt: ["Morning", "Silver", "Window", "Remember", "Technology", "Beautiful"] },
  { id: "phrases", title: "Short phrases", detail: "Read each phrase in your everyday speaking voice.", prompt: ["Good morning, AURA.", "How are you doing today?", "Let’s try something different.", "I’ll be back in a little while."] },
  { id: "sentences", title: "Longer sentences", detail: "Use a natural pace. Pause where you normally would.", prompt: ["I enjoy learning new things and exploring how technology can make everyday life easier.", "When I have a little free time, I like to spend it with the people who matter most to me."] },
  { id: "paragraph", title: "Natural paragraph", detail: "Read this passage naturally, without trying to imitate a particular accent or style.", prompt: ["Every voice has its own rhythm. Some words come quickly, while others take a little more time. I want AURA to learn the way I naturally speak, including my pauses, emphasis and everyday expression. The goal is to make our conversations feel comfortable and familiar, while keeping my voice information private and secure."] },
];
const order: Stage[] = ["words", "phrases", "sentences", "paragraph"];

export default function IdentityEnrollmentPage() {
  const [stage, setStage] = useState<Stage>("passcode");
  const [passcode, setPasscode] = useState("");
  const [name, setName] = useState("");
  const [completed, setCompleted] = useState<Stage[]>([]);
  const [paused, setPaused] = useState(false);
  const [notice, setNotice] = useState("This is an enrolment interface prototype. Passcode validation and speaker verification are not connected yet.");

  const activeStage = stages.find((item) => item.id === stage);
  const progress = useMemo(() => Math.round((completed.length / order.length) * 100), [completed]);

  function nextStage() {
    const index = order.indexOf(stage);
    if (index >= 0 && index < order.length - 1) setStage(order[index + 1]);
    else setStage("review");
    setPaused(false);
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
          <button className="identity-primary" disabled={!passcode.trim()} onClick={() => { setStage("name"); setNotice("Preview only: passcode validation is bypassed in this prototype. No identity is authenticated."); }}>Preview next step</button>
          <p className="identity-note">Prototype only: no passcode is sent or validated here.</p>
        </div>}

        {stage === "name" && <div className="identity-card">
          <span className="identity-step">SECOND · YOUR NAME</span>
          <h2>What should AURA call you?</h2>
          <label htmlFor="display-name">Preferred name</label>
          <input id="display-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" />
          <button className="identity-primary" disabled={!name.trim()} onClick={() => setStage("words")}>Start voice enrolment</button>
        </div>}

        {activeStage && <div className="identity-card">
          <span className="identity-step">VOICE ENROLMENT · {order.indexOf(stage) + 1} OF 4</span>
          <h2>{activeStage.title}</h2>
          <p>{activeStage.detail}</p>
          <div className="identity-prompts">{activeStage.prompt.map((prompt, index) => <div className="identity-prompt" key={prompt}><span>{String(index + 1).padStart(2, "0")}</span>{prompt}</div>)}</div>
          <div className="identity-actions">
            <button className="identity-secondary" onClick={() => { setPaused(true); setNotice("Your current stage is shown, but progress is not saved across devices in this prototype."); }}>Pause and resume later</button>
            <button className="identity-primary" onClick={() => { setCompleted((current) => current.includes(stage) ? current : [...current, stage]); nextStage(); }}>Mark stage complete</button>
          </div>
          {paused && <p className="identity-note">Paused. You can return to this stage when you are ready.</p>}
          <p className="identity-note">The microphone capture, audio-quality checks and speaker model are not connected yet. Marking a stage complete here does not create a voiceprint.</p>
        </div>}

        {stage === "review" && <div className="identity-card">
          <span className="identity-step">VOICE ENROLMENT · REVIEW</span>
          <h2>Enrolment stages reviewed</h2>
          <p>{name ? `Thanks, ${name}.` : "Thanks for exploring the enrolment flow."} The real system will now validate audio quality, sample coverage and speaker consistency before creating a voice profile.</p>
          <div className="identity-prompts">{order.map((item) => <div className="identity-prompt" key={item}><span>✓</span>{stages.find((entry) => entry.id === item)?.title}</div>)}</div>
          <p className="identity-note">No voice profile has been created. Speaker verification and secure profile storage must be integrated before this step can be completed.</p>
          <button className="identity-secondary" onClick={() => setStage("words")}>Review enrolment stages</button>
        </div>}

        <div className="identity-notice" role="status">{notice}</div>
        <div className="identity-footer">Your voice is personal. AURA should only retain the minimum information needed to recognise you, with clear controls to pause, re-enrol or delete your profile.</div>
      </section>
    </main>
  );
}
