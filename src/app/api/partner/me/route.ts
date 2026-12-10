import { NextResponse } from "next/server";
import { guarded } from "@/lib/partnerRoutes";
import { getPartnerAssertionKey, signPartnerAssertion } from "@/lib/partnerAssertion";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * PTN-P who is the partner behind this session + a fresh partner assertion (spec PTN-P §1) — used by the landing
 * server-to-server over the Service Binding with `Cookie: everyinn_admin_session=<jwt>`. Fresh re-read of the staff
 * row (active, role partner, session_epoch = JWT epoch): locked / logged out → 401, portal off → 404.
 * `{ id, name, phoneLast4, sessionExpiresAt (JWT exp), assertion, assertionExpiresAt }` — never the full phone.
 */
export async function GET() {
  return guarded("partner.portal", async (principal) => {
    const key = await getPartnerAssertionKey();
    if (!key) {
      console.error(JSON.stringify({ worker: "everyinn-admin", event: "partner.assertion_key_missing" }));
      return NextResponse.json({ error: "Dịch vụ đối tác tạm thời gián đoạn.", code: "PARTNER_ASSERTION_UNAVAILABLE" }, { status: 503, headers: NO_STORE });
    }
    const signed = await signPartnerAssertion({ pid: principal.id, name: principal.full_name, epoch: principal.session_epoch ?? 0 }, key);
    return NextResponse.json(
      {
        id: principal.id,
        name: principal.full_name,
        phoneLast4: String(principal.phone ?? "").slice(-4),
        sessionExpiresAt: principal.session_exp ? new Date(principal.session_exp * 1000).toISOString() : null,
        assertion: signed.token,
        assertionExpiresAt: new Date(signed.exp * 1000).toISOString(),
      },
      { headers: NO_STORE },
    );
  });
}
