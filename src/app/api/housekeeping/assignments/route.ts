import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { bulkAssignBody } from "@/lib/housekeepingBff";
import { housekeeperFields } from "@/lib/housekeepingRoutes";
import { guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 manager: assign (or unassign) up to 30 bookings at once — all or nothing. */
export async function POST(req: Request) {
  return guarded("housekeeping.manage", async (principal) => {
    const { items, housekeeperId } = bulkAssignBody(await readJson(req));
    const body = { items, ...(await housekeeperFields(housekeeperId)) };
    return relay(await bookingCore.post("/internal/v1/housekeeping/assignments", { staff: principal, body, idempotencyKey: intentKey(req, "housekeeping.assign_bulk"), maxAttempts: 1 }));
  });
}
