import { bookingCore } from "@/lib/cores";
import { splitStayBody } from "@/lib/partnerBff";
import { guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** SPL-1 partner: split-stay plans ("cho phép ghép phòng trong suốt kì nghỉ"), with partner amounts per plan. */
export async function POST(req: Request) {
  return guarded("partner.portal", async (principal) => {
    const body = splitStayBody(await readJson(req));
    return relay(await bookingCore.post("/internal/v1/availability/split-stay", { staff: principal, body }));
  });
}
