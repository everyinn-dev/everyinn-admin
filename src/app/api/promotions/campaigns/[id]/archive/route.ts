import { getCurrentStaff } from "@/lib/auth";
import { bookingCore, newIdempotencyKey } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";
import type { PromotionCampaign } from "@/types/promotions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PC-1: POST { version } (manager) — the campaign's promotions stop applying; they keep their rows. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const staff = await getCurrentStaff();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const body = (await req.json()) as Record<string, unknown>;
    const res = await bookingCore.post<{ campaign: PromotionCampaign }>(`/internal/v1/promotion-campaigns/${encodeURIComponent(id)}/archive`, {
      staff,
      idempotencyKey: newIdempotencyKey("promo-campaign-archive"),
      body: { expectedVersion: Number(body.version ?? body.expectedVersion) },
    });
    return Response.json({ success: true, campaign: res.data?.campaign });
  } catch (error: any) {
    return toHttpError(error);
  }
}
