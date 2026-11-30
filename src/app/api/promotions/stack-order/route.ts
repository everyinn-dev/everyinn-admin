import { getCurrentStaff } from "@/lib/auth";
import { bookingCore, newIdempotencyKey } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PC-1: PUT { order: [promotionId…] } (manager) — the order stackable promotions are added in. */
export async function PUT(req: Request) {
  try {
    const staff = await getCurrentStaff();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const body = (await req.json()) as { order?: unknown };
    const order = Array.isArray(body.order) ? body.order.filter((x): x is string => typeof x === "string") : [];
    const res = await bookingCore.put<{ order: { id: string; stackPriority: number }[] }>("/internal/v1/promotions/stack-order", {
      staff,
      idempotencyKey: newIdempotencyKey("promo-stack-order"),
      body: { order },
    });
    return Response.json({ success: true, order: res.data?.order ?? [] });
  } catch (error: any) {
    return toHttpError(error);
  }
}
