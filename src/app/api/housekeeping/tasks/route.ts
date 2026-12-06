import { tasksQuery } from "@/lib/housekeepingBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 manager: cleanings by checkout day (filters: housekeeper, unassigned, branch). */
export async function GET(req: Request) {
  return guarded("housekeeping.manage", async (principal) =>
    relay(await coreGet("/internal/v1/housekeeping/tasks", principal, tasksQuery(new URL(req.url).searchParams, { staff: true }))),
  );
}
