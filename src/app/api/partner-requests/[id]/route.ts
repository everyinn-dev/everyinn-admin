import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { nudgeTelegramCard, patchRequestBody } from "@/lib/partnerBff";
import { coreGet, guarded, readJson, requestIdOf, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** PTN-5 staff: request detail + live availability of every segment (open requests). */
export async function GET(_req: Request, context: RouteContext) {
  return guarded("partner_requests.view", async (principal) => {
    const id = requestIdOf((await context.params).id);
    return relay(await coreGet(`/internal/v1/booking-requests/${encodeURIComponent(id)}`, principal));
  });
}

/** PTN-5 manager: edit the draft (guest, note, guests, rooms / times) — re-priced by Core, availability warnings back. */
export async function PATCH(req: Request, context: RouteContext) {
  return guarded("partner_requests.decide", async (principal) => {
    const id = requestIdOf((await context.params).id);
    const body = patchRequestBody(await readJson(req));
    const res = await bookingCore.patch(`/internal/v1/booking-requests/${encodeURIComponent(id)}`, {
      staff: principal,
      body,
      idempotencyKey: intentKey(req, "partner_request.patch"),
      maxAttempts: 1,
    });
    await nudgeTelegramCard(principal, id);
    return relay(res);
  });
}
