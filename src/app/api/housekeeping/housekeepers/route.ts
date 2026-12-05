import { NextResponse } from "next/server";
import { listHousekeepers } from "@/lib/housekeepingRoutes";
import { guarded } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 manager: hourly housekeeper accounts for the dropdowns (inactive ones flagged, kept for old reports). */
export async function GET() {
  return guarded("housekeeping.manage", async () =>
    NextResponse.json({ housekeepers: await listHousekeepers() }, { headers: { "Cache-Control": "private, no-store" } }),
  );
}
