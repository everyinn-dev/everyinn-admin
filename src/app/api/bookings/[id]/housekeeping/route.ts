import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { assignBody } from "@/lib/housekeepingBff";
import { housekeeperFields } from "@/lib/housekeepingRoutes";
import { BffInputError } from "@/lib/partnerBff";
import { guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** HK-1 manager: who cleans this booking (expectedVersion = booking.housekeepingVersion; null = nobody). */
export async function PUT(req: Request, context: RouteContext) {
  return guarded("housekeeping.manage", async (principal) => {
    const id = (await context.params).id;
    if (!/^[A-Za-z0-9._:-]{3,64}$/.test(id)) throw new BffInputError("Mã đơn không hợp lệ.");
    const { expectedVersion, housekeeperId } = assignBody(await readJson(req));
    const body = { expectedVersion, ...(await housekeeperFields(housekeeperId)) };
    return relay(await bookingCore.put(`/internal/v1/bookings/${encodeURIComponent(id)}/housekeeping`, { staff: principal, body, idempotencyKey: intentKey(req, "housekeeping.assign"), maxAttempts: 1 }));
  });
}
