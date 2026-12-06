import { reportQuery } from "@/lib/housekeepingBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 manager: month per housekeeper; with housekeeperId the same detail the housekeeper sees. */
export async function GET(req: Request) {
  return guarded("housekeeping.manage", async (principal) =>
    relay(await coreGet("/internal/v1/reports/housekeeping", principal, reportQuery(new URL(req.url).searchParams, { staff: true }))),
  );
}
