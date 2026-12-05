import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { approveBody, nudgeTelegramCard } from "@/lib/partnerBff";
import { guarded, readJson, requestIdOf, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** PTN-5 manager: create the booking(s) atomically from the request (1..N segments) — 409 AVAILABILITY_CHANGED lists the segments. */
export async function POST(req: Request, context: RouteContext) {
  return guarded("partner_requests.decide", async (principal) => {
    const id = requestIdOf((await context.params).id);
    const body = approveBody(await readJson(req));
    const res = await bookingCore.post(`/internal/v1/booking-requests/${encodeURIComponent(id)}/approve`, {
      staff: principal,
      body,
      idempotencyKey: intentKey(req, "partner_request.approve"),
    });
    await nudgeTelegramCard(principal, id);
    return relay(res);
  });
}
