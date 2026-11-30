import { getCurrentStaff } from "@/lib/auth";
import { bookingCore } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * PC-1: "Thử giá" sandbox — POST { roomId, bookingType, checkinAt, checkoutAt, numGuests?, phone? } → every promotion
 * judged against this real stay by Booking Core + what the guest gets automatically. Reads only (no hold, no booking).
 */
export async function POST(req: Request) {
  try {
    const staff = await getCurrentStaff();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const b = (await req.json()) as Record<string, unknown>;
    const body: Record<string, unknown> = {
      roomId: b.roomId,
      bookingType: b.bookingType,
      checkinAt: b.checkinAt,
      checkoutAt: b.checkoutAt,
      numGuests: Number(b.numGuests ?? 2),
    };
    if (typeof b.phone === "string" && b.phone.trim()) body.phone = b.phone.trim();
    const res = await bookingCore.post<Record<string, unknown>>("/internal/v1/promotions/preview", { staff, body });
    return Response.json(res.data ?? {}, { headers: { "cache-control": "private, no-store" } });
  } catch (error: any) {
    return toHttpError(error);
  }
}
