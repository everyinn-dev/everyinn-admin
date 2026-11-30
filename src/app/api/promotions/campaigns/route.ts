import { getCurrentStaff } from "@/lib/auth";
import { bookingCore, newIdempotencyKey } from "@/lib/cores";
import { toHttpError } from "@/lib/apiError";
import type { PromotionCampaign } from "@/types/promotions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PC-1: campaigns (Admin-only grouping of promotions). GET ?includeArchived=1 */
export async function GET(req: Request) {
  try {
    const staff = await getCurrentStaff();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const includeArchived = new URL(req.url).searchParams.get("includeArchived") === "1";
    const res = await bookingCore.get<{ campaigns: PromotionCampaign[] }>("/internal/v1/promotion-campaigns", {
      staff,
      query: includeArchived ? { includeArchived: "1" } : {},
    });
    return Response.json({ campaigns: res.data?.campaigns ?? [] }, { headers: { "cache-control": "private, no-store" } });
  } catch (error: any) {
    return toHttpError(error);
  }
}

/** POST { name, description?, startDate?, endDate?, isActive? } (manager) */
export async function POST(req: Request) {
  try {
    const staff = await getCurrentStaff();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const body = (await req.json()) as Record<string, unknown>;
    const res = await bookingCore.post<{ campaign: PromotionCampaign }>("/internal/v1/promotion-campaigns", {
      staff,
      idempotencyKey: newIdempotencyKey("promo-campaign-create"),
      body: {
        name: String(body.name ?? "").trim(),
        description: body.description ? String(body.description).trim() : null,
        startDate: body.startDate || null,
        endDate: body.endDate || null,
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
      },
    });
    return Response.json({ success: true, campaign: res.data?.campaign }, { status: 201 });
  } catch (error: any) {
    return toHttpError(error);
  }
}
