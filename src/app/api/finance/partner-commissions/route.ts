import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** PTN-5 manager: commission by partner × check-in month (provisional / earned / void), Finance "Hoa hồng partner". */
export async function GET(req: Request) {
  return guarded("partner_commission.view", async (principal) => {
    const p = new URL(req.url).searchParams;
    const pick = (k: string) => (MONTH.test(p.get(k) ?? "") ? p.get(k)! : undefined);
    const partnerId = /^\d{1,12}$/.test(p.get("partnerId") ?? "") ? p.get("partnerId")! : undefined;
    return relay(await coreGet("/internal/v1/reports/partner-commissions", principal, { from: pick("from"), to: pick("to"), partnerId }));
  });
}
