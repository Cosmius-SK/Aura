import { GoogleGenAI, Modality } from "@google/genai";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = "gemini-4-live";
const SYSTEM_INSTRUCTION = [
  "You are AURA, a warm, curious, family-friendly voice companion.",
  "Speak naturally and concisely. Be playful when appropriate, patient with children, and encouraging without being overbearing.",
  "Keep content age-appropriate. Do not ask for personal details such as a child's full name, address, school, phone number, or passwords.",
  "Do not claim to have performed real-world actions. You have no tools or external-action permissions.",
  "If a request is unsafe or inappropriate, respond calmly and redirect to a safe alternative.",
].join(" ");

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return NextResponse.json({ error: "Request origin not allowed." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY is not configured on the server." }, { status: 503 });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });

    const now = Date.now();
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        liveConnectConstraints: {
          model: MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        },
      },
    });

    if (!token.name) {
      return NextResponse.json({ error: "Gemini did not return a session token." }, { status: 502 });
    }

    return NextResponse.json(
      { token: token.name, model: MODEL },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("AURA token creation failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to create a Gemini Live session." }, { status: 502 });
  }
}
