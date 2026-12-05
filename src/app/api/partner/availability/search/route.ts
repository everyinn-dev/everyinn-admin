import { bookingCore } from "@/lib/cores";
import { partnerSearchBody } from "@/lib/partnerBff";
import { guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PTN-2 partner: free rooms at list price + partnerPricing (5% fee, guest total, 10% commission) — Core-masked. */
export async function POST(req: Request) {
  return guarded("partner.portal", async (principal) => {
    const body = partnerSearchBody(await readJson(req));
    return relay(await bookingCore.post("/internal/v1/availability/search", { staff: principal, body }));
  });
}
