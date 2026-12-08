import { NextRequest, NextResponse } from "next/server";
import { digestSession, sameOrigin, supabaseRpc } from "@/lib/identity/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type EnrollmentState = { ok: boolean; identity?: unknown; enrollment?: unknown; stages?: unknown[] };

export async function GET(request: NextRequest) {
  const token = request.cookies.get("aura_enrollment")?.value;
  if (!token) return NextResponse.json({ error: "Enrolment session required." }, { status: 401 });

  try {
    const result = await supabaseRpc<EnrollmentState>("get_aura_enrollment", {
      p_session_digest: digestSession(token),
    });
    if (!result?.ok) return NextResponse.json({ error: "Enrolment session expired or invalid." }, { status: 401 });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("AURA enrolment retrieval failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to retrieve enrolment." }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request not allowed." }, { status: 403 });
  const token = request.cookies.get("aura_enrollment")?.value;
  if (!token) return NextResponse.json({ error: "Enrolment session required." }, { status: 401 });

  try {
    const body = await request.json();
    const stage = typeof body.stage === "string" ? body.stage : "";
    const action = typeof body.action === "string" ? body.action : "";
    if (!["words", "phrases", "sentences", "paragraph"].includes(stage) || !["begin", "pause", "resume"].includes(action)) {
      return NextResponse.json({ error: "Invalid enrolment progress update." }, { status: 400 });
    }

    const result = await supabaseRpc<{ ok: boolean }>("update_aura_enrollment_progress", {
      p_session_digest: digestSession(token),
      p_stage: stage,
      p_action: action,
    });
    if (!result?.ok) return NextResponse.json({ error: "Enrolment session expired or invalid." }, { status: 401 });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("AURA enrolment progress update failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to update enrolment progress." }, { status: 503 });
  }
}
