import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { BffInputError, nudgeTelegramCard } from "@/lib/partnerBff";
import { guarded, readJson, requestIdOf, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** PTN-3 partner: withdraw my request while it is still open (the Telegram card then says "Partner đã huỷ"). */
export async function POST(req: Request, context: RouteContext) {
  return guarded("partner.portal", async (principal) => {
    const id = requestIdOf((await context.params).id);
    const body = await readJson(req);
    const expectedVersion = Number(body.expectedVersion);
    if (!Number.isInteger(expectedVersion)) throw new BffInputError("Thiếu phiên bản (expectedVersion).");
    const res = await bookingCore.post(`/internal/v1/booking-requests/${encodeURIComponent(id)}/cancel`, {
      staff: principal,
      body: { expectedVersion },
      idempotencyKey: intentKey(req, "partner_request.cancel"),
    });
    await nudgeTelegramCard(principal, id);
    return relay(res);
  });
}
