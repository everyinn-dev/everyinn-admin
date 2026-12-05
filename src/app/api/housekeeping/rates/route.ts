import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { rateBody } from "@/lib/housekeepingBff";
import { coreGet, guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** HK-1 manager: hourly rate history + current rate. */
export async function GET() {
  return guarded("housekeeping.manage", async (principal) => relay(await coreGet("/internal/v1/housekeeping/rates", principal)));
}

/** HK-1 manager: set the hourly rate from a date (work is paid at the rate of its own day). */
export async function POST(req: Request) {
  return guarded("housekeeping.manage", async (principal) =>
    relay(await bookingCore.post("/internal/v1/housekeeping/rates", { staff: principal, body: rateBody(await readJson(req)), idempotencyKey: intentKey(req, "housekeeping.rate"), maxAttempts: 1 })),
  );
}
