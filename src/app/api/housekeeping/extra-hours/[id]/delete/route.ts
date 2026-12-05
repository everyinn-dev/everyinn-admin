import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { ENTRY_ID_RE } from "@/lib/housekeepingBff";
import { BffInputError } from "@/lib/partnerBff";
import { guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** HK-1 manager: remove extra hours (soft delete, expectedVersion). */
export async function POST(req: Request, context: RouteContext) {
  return guarded("housekeeping.manage", async (principal) => {
    const id = (await context.params).id;
    if (!ENTRY_ID_RE.test(id)) throw new BffInputError("Mã giờ phát sinh không hợp lệ.");
    const raw = await readJson(req);
    const expectedVersion = Number(raw.expectedVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new BffInputError("Thiếu phiên bản (expectedVersion).");
    return relay(await bookingCore.post(`/internal/v1/housekeeping/extra-hours/${encodeURIComponent(id)}/delete`, { staff: principal, body: { expectedVersion }, idempotencyKey: intentKey(req, "housekeeping.extra.delete"), maxAttempts: 1 }));
  });
}
