import { listQuery } from "@/lib/partnerBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PTN-5 staff: partner booking requests (tab "Yêu cầu từ partner", popup, Topbar bell) — ETag for polling. */
export async function GET(req: Request) {
  return guarded("partner_requests.view", async (principal) => {
    const url = new URL(req.url);
    return relay(await coreGet("/internal/v1/booking-requests", principal, listQuery(url.searchParams, { staff: true }), req.headers.get("if-none-match")));
  });
}
