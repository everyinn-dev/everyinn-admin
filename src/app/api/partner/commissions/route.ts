import { incomeQuery } from "@/lib/partnerBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * PTN-L partner "Thu nhập": my commission by check-in month (`?from=YYYY-MM&to=YYYY-MM`, ≤ 12 months, default the
 * last 3). Booking Core forces partner_id = the actor; no partnerId is ever forwarded. ETag/304 relayed.
 */
export async function GET(req: Request) {
  return guarded("partner.portal", async (principal) => {
    const query = incomeQuery(new URL(req.url).searchParams);
    return relay(await coreGet("/internal/v1/reports/partner-commissions", principal, query, req.headers.get("if-none-match")));
  });
}
