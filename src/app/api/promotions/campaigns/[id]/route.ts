import { getCurrentStaff } from "@/lib/auth";
import { bookingCore, newIdempotencyKey } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";
import type { PromotionCampaign } from "@/types/promotions";
import { campaignDisplayFields } from "@/lib/campaignFields";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PC-1/PC-3: PATCH { version, name?, description?, contentLines?, isPublic?, sortOrder?, isActive? } (manager) */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const staff = await getCurrentStaff();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const body = (await req.json()) as Record<string, unknown>;
    const coreBody: Record<string, unknown> = { expectedVersion: Number(body.version ?? body.expectedVersion) };
    if (body.name !== undefined) coreBody.name = String(body.name).trim();
    if (body.description !== undefined) coreBody.description = body.description ? String(body.description).trim() : null;
    if (body.isActive !== undefined) coreBody.isActive = Boolean(body.isActive);
    Object.assign(coreBody, campaignDisplayFields(body));
    const res = await bookingCore.patch<{ campaign: PromotionCampaign }>(`/internal/v1/promotion-campaigns/${encodeURIComponent(id)}`, {
      staff,
      idempotencyKey: newIdempotencyKey("promo-campaign-update"),
      body: coreBody,
    });
    return Response.json({ success: true, campaign: res.data?.campaign });
  } catch (error: any) {
    return toHttpError(error);
  }
}
