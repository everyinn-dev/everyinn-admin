import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isPartnerPortalEnabled } from "@/lib/features";
import { phoneCheck } from "@/lib/partnerPhone";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Worker secret PARTNER_INTERNAL_SECRET (shared with the landing), from the Cloudflare env or process.env locally. */
async function internalSecret(): Promise<string | undefined> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const v = (env as unknown as Record<string, string | undefined>).PARTNER_INTERNAL_SECRET;
    if (v) return v;
  } catch {
    // local Node / static build
  }
  return typeof process !== "undefined" ? process.env?.PARTNER_INTERNAL_SECRET : undefined;
}

/**
 * PTN-L server-to-server only (landing → Admin): `{ phone }` → `{ partner: boolean }` — is this phone an ACTIVE
 * partner login? Requires `x-ei-internal: <PARTNER_INTERNAL_SECRET>`; secret unset / wrong header / portal off → 404
 * (the route does not reveal itself). Never logs the phone. No throttle here: the landing rate-limits its callers.
 */
export async function POST(req: Request) {
  try {
    const res = await phoneCheck({
      secret: await internalSecret(),
      header: req.headers.get("x-ei-internal"),
      enabled: isPartnerPortalEnabled,
      body: () => req.json().catch(() => null),
      db: getDb,
    });
    return NextResponse.json(res.body, { status: res.status, headers: NO_STORE });
  } catch (err) {
    console.error(JSON.stringify({ worker: "everyinn-admin", event: "partner.phone_check_failed", error: String((err as Error)?.message ?? err).slice(0, 160) }));
    return NextResponse.json({ error: "Internal Server Error", code: "INTERNAL" }, { status: 500, headers: NO_STORE });
  }
}
