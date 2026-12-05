import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { createRequestBody, listQuery, nudgeTelegramCard } from "@/lib/partnerBff";
import { coreGet, guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PTN-3 partner: my requests (Core forces partner_id = me), keyset + ETag for polling. */
export async function GET(req: Request) {
  return guarded("partner.portal", async (principal) => {
    const url = new URL(req.url);
    return relay(await coreGet("/internal/v1/booking-requests", principal, listQuery(url.searchParams, { staff: false }), req.headers.get("if-none-match")));
  });
}

/** PTN-3 partner: "Gửi yêu cầu đặt phòng" — one Idempotency-Key per click; 409 PRICE_CHANGED shows the new price. */
export async function POST(req: Request) {
  return guarded("partner.portal", async (principal) => {
    const body = createRequestBody(await readJson(req));
    const res = await bookingCore.post<{ request: { id: string } }>("/internal/v1/booking-requests", {
      staff: principal,
      body,
      idempotencyKey: intentKey(req, "partner_request.create"),
    });
    await nudgeTelegramCard(principal, res.data!.request.id);
    return relay(res, 201);
  });
}
