import { NextResponse } from "next/server";
import { guarded } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * PTN-L who is the partner behind this session — used by the landing (`saigonliving`) server-to-server over the
 * Service Binding with `Cookie: everyinn_admin_session=<jwt>` (no Origin/Referer involved). Fresh re-read of the
 * staff row: a locked account → 401, portal off → 404. The phone is the partner's own login phone (unmasked).
 */
export async function GET() {
  return guarded("partner.portal", async (principal) =>
    NextResponse.json({ id: principal.id, name: principal.full_name, phone: principal.phone }, { headers: { "Cache-Control": "private, no-store" } }),
  );
}
