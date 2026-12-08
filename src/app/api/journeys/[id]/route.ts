import { journeyIdOf } from "@/lib/journeysBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** JRN-1 manager: one journey with its steps, links and current stuck reasons — ETag pass-through. */
export async function GET(req: Request, context: RouteContext) {
  return guarded("journeys.view", async (principal) => {
    const id = journeyIdOf((await context.params).id);
    return relay(await coreGet(`/internal/v1/journeys/${encodeURIComponent(id)}`, principal, undefined, req.headers.get("if-none-match")));
  });
}
