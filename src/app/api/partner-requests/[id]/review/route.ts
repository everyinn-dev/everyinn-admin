import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { nudgeTelegramCard } from "@/lib/partnerBff";
import { guarded, readJson, requestIdOf, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** PTN-5 manager opened the request: pending → reviewing (partner sees "Chủ nhà đang xử lý"). */
export async function POST(req: Request, context: RouteContext) {
  return guarded("partner_requests.decide", async (principal) => {
    const id = requestIdOf((await context.params).id);
    const body = { expectedVersion: Number((await readJson(req)).expectedVersion) };
    const res = await bookingCore.post(`/internal/v1/booking-requests/${encodeURIComponent(id)}/review`, {
      staff: principal,
      body,
      idempotencyKey: intentKey(req, "partner_request.review"),
    });
    await nudgeTelegramCard(principal, id);
    return relay(res);
  });
}
