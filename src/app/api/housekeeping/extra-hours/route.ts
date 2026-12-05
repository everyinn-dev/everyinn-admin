import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { extraCreateBody, extrasQuery } from "@/lib/housekeepingBff";
import { housekeeperFields } from "@/lib/housekeepingRoutes";
import { coreGet, guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 manager: extra hours by work date. */
export async function GET(req: Request) {
  return guarded("housekeeping.manage", async (principal) =>
    relay(await coreGet("/internal/v1/housekeeping/extra-hours", principal, extrasQuery(new URL(req.url).searchParams))),
  );
}

/** HK-1 manager: add extra hours (corridor / helping / other) for one housekeeper and day. */
export async function POST(req: Request) {
  return guarded("housekeeping.manage", async (principal) => {
    const { housekeeperId, ...rest } = extraCreateBody(await readJson(req));
    const body = { ...rest, ...(await housekeeperFields(housekeeperId)) };
    const res = await bookingCore.post("/internal/v1/housekeeping/extra-hours", { staff: principal, body, idempotencyKey: intentKey(req, "housekeeping.extra.create"), maxAttempts: 1 });
    return relay(res, res.status === 201 ? 201 : 200);
  });
}
