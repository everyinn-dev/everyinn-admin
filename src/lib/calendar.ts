/** LSB-6 — shared helpers for the calendar BFF routes. */

/** Shape-checks the calendar scope; Booking Core validates the rest (room ↔ class, past dates, manager role). */
export function overrideScope(body: Record<string, unknown>) {
  return {
    roomClass: body.roomClass,
    roomId: typeof body.roomId === "string" && body.roomId ? body.roomId : null,
    ratePlanCodes: Array.isArray(body.ratePlanCodes) ? body.ratePlanCodes : [],
    fromDate: body.fromDate,
    toDate: body.toDate,
    ...(Array.isArray(body.weekdays) && body.weekdays.length ? { weekdays: body.weekdays } : {}),
  };
}

const ROOM_RATE_PLANS = ["combo3h", "overnight", "dayroom"] as const;

/**
 * RP-3: whitelists the PUT /api/room-rates body for Booking Core PUT /internal/v1/room-rates.
 * Scope is either roomIds (≤ 30) or a whole class (roomClass [+ propertyId]); rates keep only the three list plans
 * as non-negative integers. Returns null when nothing usable is left (no scope or no price).
 */
export function roomRatesBody(body: Record<string, unknown>) {
  const raw = (body.rates && typeof body.rates === "object" ? body.rates : {}) as Record<string, unknown>;
  const rates: Partial<Record<(typeof ROOM_RATE_PLANS)[number], number>> = {};
  for (const p of ROOM_RATE_PLANS) {
    if (raw[p] === undefined || raw[p] === null || raw[p] === "") continue;
    const n = Math.round(Number(raw[p]));
    if (!Number.isFinite(n) || n < 0) return null;
    rates[p] = n;
  }
  if (Object.keys(rates).length === 0) return null;
  const roomIds = Array.isArray(body.roomIds) ? body.roomIds.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 30) : [];
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : undefined;
  const scope =
    roomIds.length > 0
      ? { roomIds }
      : typeof body.roomClass === "string" && body.roomClass
        ? { roomClass: body.roomClass, ...(typeof body.propertyId === "string" && body.propertyId ? { propertyId: body.propertyId } : {}) }
        : null;
  if (!scope) return null;
  return { ...scope, rates, ...(note ? { note } : {}) };
}
