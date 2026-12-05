import { bookingCore } from "@/lib/cores";
import { splitStayBody } from "@/lib/partnerBff";
import { guarded, readJson, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** SPL-1 staff: split-stay plans for "Tìm & Đặt Phòng" (same planner as the partner portal, list prices). */
export async function POST(req: Request) {
  return guarded("staff.app", async (principal) => {
    const body = splitStayBody(await readJson(req));
    return relay(await bookingCore.post("/internal/v1/availability/split-stay", { staff: principal, body }));
  });
}
