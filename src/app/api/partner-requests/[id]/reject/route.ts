import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { nudgeTelegramCard, rejectBody } from "@/lib/partnerBff";
import { guarded, readJson, requestIdOf, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** PTN-5 manager: reject with a reason the partner sees (preset code, or other + text). */
export async function POST(req: Request, context: RouteContext) {
  return guarded("partner_requests.decide", async (principal) => {
    const id = requestIdOf((await context.params).id);
    const body = rejectBody(await readJson(req));
    const res = await bookingCore.post(`/internal/v1/booking-requests/${encodeURIComponent(id)}/reject`, {
      staff: principal,
      body,
      idempotencyKey: intentKey(req, "partner_request.reject"),
    });
    await nudgeTelegramCard(principal, id);
    return relay(res);
  });
}
