import { coreGet, guarded, requestIdOf, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** PTN-3 partner: one of my requests, with the bookings it created and their commission state (404 if not mine). */
export async function GET(_req: Request, context: RouteContext) {
  return guarded("partner.portal", async (principal) => {
    const id = requestIdOf((await context.params).id);
    return relay(await coreGet(`/internal/v1/booking-requests/${encodeURIComponent(id)}`, principal));
  });
}
