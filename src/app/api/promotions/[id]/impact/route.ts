import { getCurrentStaff } from "@/lib/auth";
import { bookingCore } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PC-2: what changing / switching off / archiving this promotion touches (shown before the action). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const staff = await getCurrentStaff();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const res = await bookingCore.get<{ impact: unknown }>(`/internal/v1/promotions/${encodeURIComponent(id)}/impact`, { staff });
    return Response.json(res.data ?? {}, { headers: { "cache-control": "private, no-store" } });
  } catch (error: any) {
    return toHttpError(error);
  }
}
