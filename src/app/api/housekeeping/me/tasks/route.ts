import { tasksQuery } from "@/lib/housekeepingBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 housekeeper: own cleaning shifts (Core forces the actor's own rows and hides guest names). */
export async function GET(req: Request) {
  return guarded("housekeeping.portal", async (principal) =>
    relay(await coreGet("/internal/v1/housekeeping/tasks", principal, tasksQuery(new URL(req.url).searchParams, { staff: false }))),
  );
}
