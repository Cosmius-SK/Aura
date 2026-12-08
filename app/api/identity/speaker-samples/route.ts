import { createCipheriv, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { digestSession, sameOrigin, supabaseRpc } from "@/lib/identity/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type EnrollmentResult = {
  ok: boolean;
  identity?: { id: string; status: string };
  enrollment?: { id: string; current_stage: string };
};

function encryptionKey(): Buffer {
  const encoded = process.env.AURA_SPEAKER_ENCRYPTION_KEY ?? "";
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("Speaker encryption key must be 32 bytes (base64).");
  return key;
}

function encryptEmbedding(embedding: number[], key: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const plaintext = Buffer.from(JSON.stringify(embedding), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Versioned envelope: nonce (12) || auth tag (16) || ciphertext.
  return Buffer.concat([nonce, tag, ciphertext]).toString("base64");
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request not allowed." }, { status: 403 });
  const sessionToken = request.cookies.get("aura_enrollment")?.value;
  if (!sessionToken) return NextResponse.json({ error: "Enrolment session required." }, { status: 401 });

  const serviceUrl = process.env.AURA_SPEAKER_SERVICE_URL;
  const serviceKey = process.env.AURA_SPEAKER_SERVICE_KEY;
  const keyVersion = process.env.AURA_SPEAKER_ENCRYPTION_KEY_VERSION;
  if (!serviceUrl || !serviceKey || !keyVersion) {
    return NextResponse.json({ error: "Speaker recognition is not configured yet." }, { status: 503 });
  }

  try {
    const key = encryptionKey();
    const form = await request.formData();
    const audio = form.get("audio");
    const stage = form.get("stage");
    if (!(audio instanceof File) || !["words", "phrases", "sentences", "paragraph"].includes(String(stage))) {
      return NextResponse.json({ error: "A valid audio sample and enrolment stage are required." }, { status: 400 });
    }
    if (audio.size < 1 || audio.size > 8 * 1024 * 1024 || !audio.type.startsWith("audio/")) {
      return NextResponse.json({ error: "Audio must be a supported recording under 8 MB." }, { status: 413 });
    }

    const enrollment = await supabaseRpc<EnrollmentResult>("get_aura_enrollment", {
      p_session_digest: digestSession(sessionToken),
    });
    if (!enrollment?.ok || !enrollment.identity?.id || !enrollment.enrollment?.id) {
      return NextResponse.json({ error: "Enrolment session expired or invalid." }, { status: 401 });
    }
    if (enrollment.enrollment.current_stage !== stage) {
      return NextResponse.json({ error: "This is not the active enrolment stage." }, { status: 409 });
    }

    const upstream = new URL("/v1/embedding", serviceUrl);
    const payload = new FormData();
    payload.set("audio", audio, audio.name || "sample.audio");
    const response = await fetch(upstream, {
      method: "POST",
      headers: { Authorization: `Bearer ${serviceKey}` },
      body: payload,
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      return NextResponse.json({ error: "Speaker model could not process this sample. Please retry." }, { status: 502 });
    }
    const modelResult = await response.json() as {
      model?: string;
      model_revision?: string;
      embedding?: number[];
      dimensions?: number;
    };
    if (!Array.isArray(modelResult.embedding) || modelResult.embedding.length < 64 ||
        modelResult.embedding.length > 4096 || !modelResult.embedding.every(Number.isFinite)) {
      return NextResponse.json({ error: "Speaker model returned an invalid embedding." }, { status: 502 });
    }

    const encrypted = encryptEmbedding(modelResult.embedding, key);
    const saved = await supabaseRpc<{ ok: boolean }>("save_aura_speaker_template", {
      p_session_digest: digestSession(sessionToken),
      p_provider: "speechbrain",
      p_model_version: `${modelResult.model ?? "ecapa-tdnn"}@${modelResult.model_revision ?? "unverified"}`,
      p_encrypted_embedding_base64: encrypted,
      p_encryption_key_version: keyVersion,
      p_quality_metadata: { stage, dimensions: modelResult.dimensions ?? modelResult.embedding.length },
    });
    if (!saved?.ok) {
      return NextResponse.json({ error: "Could not save the encrypted speaker sample." }, { status: 503 });
    }

    return NextResponse.json({
      ok: true,
      model: modelResult.model,
      dimensions: modelResult.dimensions,
      rawAudioRetained: false,
      embeddingEncrypted: true,
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("AURA speaker sample processing failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to process this speaker sample." }, { status: 503 });
  }
}
