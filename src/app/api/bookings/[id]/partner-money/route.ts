import { NextResponse } from "next/server";
import { intentKey } from "@/lib/bffIdempotency";
import { bookingCore } from "@/lib/cores";
import { BffInputError } from "@/lib/partnerBff";
import { partnerMoneyBody, partnerMoneyCoreCall, partnerMoneyHistory } from "@/lib/partnerMoney";
import { guarded, readJson } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "private, no-store" };

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function bookingIdOf(context: RouteContext): Promise<string> {
  const id = (await context.params).id;
  if (!/^[A-Za-z0-9._:-]{3,64}$/.test(id)) throw new BffInputError("Mã đơn không hợp lệ.");
  return id;
}

/** PTN-P9 quản lí: hand edits of the agreed price / commission (from the booking's audit events). */
export async function GET(_req: Request, context: RouteContext) {
  return guarded("partner_money.edit", async (principal) => {
    const id = await bookingIdOf(context);
    const res = await bookingCore.get<{ audit?: Parameters<typeof partnerMoneyHistory>[0] }>(`/internal/v1/bookings/${encodeURIComponent(id)}`, { staff: principal });
    return NextResponse.json({ items: partnerMoneyHistory(res.data?.audit ?? []) }, { headers: NO_STORE });
  });
}

/** PTN-P9 quản lí: { kind: "agreed" | "commission", amount, reason, expectedVersion } — 409 = stale version. */
export async function PATCH(req: Request, context: RouteContext) {
  return guarded("partner_money.edit", async (principal) => {
    const id = await bookingIdOf(context);
    const edit = partnerMoneyBody(await readJson(req));
    const call = partnerMoneyCoreCall(id, edit);
    await bookingCore.patch(call.path, { staff: principal, body: call.body, idempotencyKey: intentKey(req, `partner_money.${edit.kind}`), maxAttempts: 1 });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  });
}
