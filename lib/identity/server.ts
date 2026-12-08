import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const supabaseUrl = () => process.env.AURA_SUPABASE_URL;
const supabaseSecret = () => process.env.AURA_SUPABASE_SECRET_KEY;
const invitationPepper = () => process.env.AURA_INVITATION_PEPPER;
const sessionPepper = () => process.env.AURA_SESSION_SECRET;

export function assertIdentityEnvironment() {
  if (!supabaseUrl() || !supabaseSecret() || !invitationPepper() || !sessionPepper()) {
    throw new Error("AURA identity server environment is incomplete.");
  }
}

export function digestInvitation(code: string) {
  return createHmac("sha256", invitationPepper()!).update(code.trim().toUpperCase()).digest("hex");
}

export function digestSession(token: string) {
  return createHmac("sha256", sessionPepper()!).update(token).digest("hex");
}

export function digestRateKey(value: string) {
  return createHmac("sha256", invitationPepper()!).update(value).digest("hex");
}

export function constantTimeSecretMatch(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function supabaseRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  assertIdentityEnvironment();
  const response = await fetch(`${supabaseUrl()}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: supabaseSecret()!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    cache: "no-store",
  });

  if (!response.ok) {
    // Do not return database details or credentials to the browser.
    throw new Error(`Identity database request failed (${response.status}).`);
  }

  return response.json() as Promise<T>;
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
