import { journeyListQuery } from "@/lib/journeysBff";
import { coreGet, guarded, relay } from "@/lib/partnerRoutes";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** JRN-1 manager: search / list booking journeys (q, status, channel, from, to, stuck, hasError, cursor) — ETag pass-through. */
export async function GET(req: Request) {
  return guarded("journeys.view", async (principal) =>
    relay(await coreGet("/internal/v1/journeys", principal, journeyListQuery(new URL(req.url).searchParams), req.headers.get("if-none-match"))),
  );
}
