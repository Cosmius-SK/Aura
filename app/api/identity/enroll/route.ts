import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { digestInvitation, digestRateKey, digestSession, sameOrigin, supabaseRpc } from "@/lib/identity/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type StartResult = { ok: boolean; rate_limited?: boolean; identity_id?: string; enrollment_session_id?: string; expires_at?: string };

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request not allowed." }, { status: 403 });

  try {
    const body = await request.json();
    const passcode = typeof body.passcode === "string" ? body.passcode.trim() : "";
    const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (passcode.length < 8 || passcode.length > 100 || displayName.length < 1 || displayName.length > 80) {
      return NextResponse.json({ error: "Enter a valid invitation passcode and preferred name." }, { status: 400 });
    }

    const source = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const rateKeyDigest = digestRateKey(source);
    const sessionToken = randomBytes(32).toString("base64url");
    const result = await supabaseRpc<StartResult>("start_aura_enrollment", {
      p_code_digest: digestInvitation(passcode),
      p_rate_key_digest: rateKeyDigest,
      p_display_name: displayName,
      p_session_digest: digestSession(sessionToken),
    });

    if (!result?.ok) {
      return NextResponse.json(
        { error: result.rate_limited ? "Too many attempts. Try again later." : "The invitation passcode is invalid or unavailable." },
        { status: result.rate_limited ? 429 : 400 },
      );
    }

    const response = NextResponse.json({
      identity: { id: result.identity_id, displayName },
      enrollment: { id: result.enrollment_session_id, currentStage: "words", expiresAt: result.expires_at },
    });
    response.cookies.set("aura_enrollment", sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/api/identity",
      maxAge: 7 * 24 * 60 * 60,
    });
    response.headers.set("Cache-Control", "no-store, max-age=0");
    return response;
  } catch (error) {
    console.error("AURA enrolment start failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to start enrolment. Check server configuration." }, { status: 503 });
  }
}
