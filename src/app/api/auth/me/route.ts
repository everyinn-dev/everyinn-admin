import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { freshPrincipal, getCurrentPrincipal, SESSION_COOKIE_NAME } from "@/lib/auth";
import { verifyStaffJwt } from "@/lib/jwt";
import { isAiNavEnabled, isPartnerPortalEnabled, isRoomPricingEnabled, isHousekeepingEnabled } from "@/lib/features";
import { homePathFor } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    // PTN-1: staff or partner — the shells route each role to its own home (homePath)
    const principal = await getCurrentPrincipal(db);

    if (!principal || (principal.role === "partner" && !(await isPartnerPortalEnabled()))) {
      return NextResponse.json({ authenticated: false, staff: null }, { status: 401 });
    }
    // PTN-P: a partner session is re-checked against the row (active + session_epoch): logout / lock → 401 at once
    let staff = principal;
    if (principal.role === "partner") {
      const fresh = await freshPrincipal(db, principal);
      if (!fresh.ok) return NextResponse.json({ authenticated: false, staff: null }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
      staff = fresh.principal;
    }

    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const payload = token ? await verifyStaffJwt(token) : null;
    const expiresAt = payload?.exp ? payload.exp * 1000 : Date.now() + 86400 * 1000;
    const aiNavEnabled = await isAiNavEnabled();
    const roomPricingEnabled = await isRoomPricingEnabled(); // RP-3
    const housekeepingEnabled = await isHousekeepingEnabled(); // HK-1: staff UI (drawer housekeeper card)

    return NextResponse.json({
      authenticated: true,
      staff: {
        id: staff.id,
        phone: staff.phone,
        fullName: staff.full_name,
        role: staff.role,
        homePath: homePathFor(staff.role),
        expiresAt,
        aiNavEnabled,
        roomPricingEnabled,
        housekeepingEnabled,
      },
      features: {
        aiNavEnabled,
        roomPricingEnabled,
        housekeepingEnabled,
      },

    });
  } catch (error) {
    console.error("Auth me API error:", error);
    return NextResponse.json({ authenticated: false, staff: null }, { status: 500 });
  }
}
