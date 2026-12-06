import { reportQuery } from "@/lib/housekeepingBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 housekeeper: own month (hours, extra hours, pay) with the item detail. */
export async function GET(req: Request) {
  return guarded("housekeeping.portal", async (principal) =>
    relay(await coreGet("/internal/v1/reports/housekeeping", principal, reportQuery(new URL(req.url).searchParams, { staff: false }))),
  );
}
