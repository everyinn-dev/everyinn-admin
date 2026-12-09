import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { revokePortalSession, SESSION_COOKIE_NAME } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "private, no-store" };

/** CSRF: a browser POST from another site carries its Origin; server-to-server calls (landing) carry none. */
function crossSite(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const host = req.headers.get("host") ?? new URL(req.url).host;
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

/**
 * PTN-P partner logout (portal shell and the landing, server-to-server with `Cookie: everyinn_admin_session=<jwt>`).
 * Bumps staff.session_epoch when the JWT is still current — this JWT and every other one of the account stop working
 * at once on Admin, Booking Core and agent-core (the next /api/partner/me refuses to sign an assertion) — logs
 * `logout` + `epoch_bump` in partner_auth_events and clears the cookie. Always 200 (idempotent), except cross-site.
 */
export async function POST(req: NextRequest) {
  if (crossSite(req)) return NextResponse.json({ error: "Forbidden", code: "CROSS_SITE" }, { status: 403, headers: NO_STORE });
  let revoked = false;
  try {
    revoked = await revokePortalSession(await getDb(), req.cookies.get(SESSION_COOKIE_NAME)?.value, req.headers);
  } catch (err) {
    console.error(JSON.stringify({ worker: "everyinn-admin", event: "partner.logout_failed", error: String((err as Error)?.message ?? err).slice(0, 160) }));
  }
  const res = NextResponse.json({ success: true, revoked }, { headers: NO_STORE });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
