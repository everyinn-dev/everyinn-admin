import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { ENTRY_ID_RE, extraPatchBody } from "@/lib/housekeepingBff";
import { BffInputError } from "@/lib/partnerBff";
import { guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** HK-1 manager: edit extra hours (expectedVersion). */
export async function PATCH(req: Request, context: RouteContext) {
  return guarded("housekeeping.manage", async (principal) => {
    const id = (await context.params).id;
    if (!ENTRY_ID_RE.test(id)) throw new BffInputError("Mã giờ phát sinh không hợp lệ.");
    const body = extraPatchBody(await readJson(req));
    return relay(await bookingCore.patch(`/internal/v1/housekeeping/extra-hours/${encodeURIComponent(id)}`, { staff: principal, body, idempotencyKey: intentKey(req, "housekeeping.extra.update"), maxAttempts: 1 }));
  });
}
