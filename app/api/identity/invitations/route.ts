import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { constantTimeSecretMatch, digestInvitation, sameOrigin, supabaseRpc } from "@/lib/identity/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request not allowed." }, { status: 403 });

  const expected = process.env.AURA_MAKER_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!expected || !provided || !constantTimeSecretMatch(provided, expected)) {
    return NextResponse.json({ error: "Maker authorization required." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 120) : "Maker invitation";
    const maxUses = Number.isInteger(body.maxUses) ? Number(body.maxUses) : 1;
    const expiresInDays = Number.isInteger(body.expiresInDays) ? Number(body.expiresInDays) : 30;

    if (maxUses < 1 || maxUses > 100 || expiresInDays < 1 || expiresInDays > 365) {
      return NextResponse.json({ error: "maxUses must be 1–100 and expiresInDays must be 1–365." }, { status: 400 });
    }

    const code = `AURA-${randomBytes(9).toString("base64url").toUpperCase()}`;
    const codeDigest = digestInvitation(code);
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

    await supabaseRpc<string>("create_aura_invitation", {
      p_code_digest: codeDigest,
      p_label: label || "Maker invitation",
      p_expires_at: expiresAt,
      p_max_uses: maxUses,
    });

    return NextResponse.json(
      { code, expiresAt, maxUses, note: "This code is shown once. Store or share it securely." },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("AURA invitation issuance failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to issue an invitation." }, { status: 503 });
  }
}
