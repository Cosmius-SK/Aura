"use client";

import { useState } from "react";
import "./maker.css";

export default function MakerPage() {
  const [secret, setSecret] = useState("");
  const [label, setLabel] = useState("Family member");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function issueInvitation() {
    setBusy(true);
    setError("");
    setCode("");
    try {
      const response = await fetch("/api/identity/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
        body: JSON.stringify({ label, maxUses: 1, expiresInDays: 7 }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to issue invitation.");
      setCode(data.code);
      setSecret("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to issue invitation.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="maker-screen">
      <section className="maker-panel">
        <a className="maker-back" href="/">← AURA</a>
        <p className="maker-kicker">AURA · MAKER CONSOLE</p>
        <h1>Issue a family invitation.</h1>
        <p className="maker-intro">Create a single-use enrolment code. The code is shown once; share it only with the intended family member.</p>
        <label htmlFor="maker-secret">Maker secret</label>
        <input id="maker-secret" type="password" autoComplete="off" value={secret} onChange={(event) => setSecret(event.target.value)} placeholder="Enter AURA_MAKER_SECRET" />
        <label htmlFor="invite-label">Invitation label</label>
        <input id="invite-label" maxLength={120} value={label} onChange={(event) => setLabel(event.target.value)} />
        <button disabled={!secret.trim() || busy} onClick={() => void issueInvitation()}>{busy ? "Issuing…" : "Issue one-time invitation"}</button>
        {error && <p className="maker-error" role="alert">{error}</p>}
        {code && <div className="maker-code" role="status"><span>ONE-TIME INVITATION CODE</span><strong>{code}</strong><button className="maker-copy" onClick={() => void navigator.clipboard?.writeText(code)}>Copy code</button><p>Valid for 7 days · 1 use. This code will not be shown again after you leave or refresh this page.</p></div>}
        <p className="maker-foot">The Maker secret is sent only to AURA's server for validation and is not saved in browser storage. Use this console only on your trusted device.</p>
      </section>
    </main>
  );
}
