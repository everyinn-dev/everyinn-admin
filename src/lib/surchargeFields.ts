/**
 * HS-1: Admin legacy surcharge form → Booking Core SurchargeRule body.
 * Core speaks ruleType / calcMethod / chargeUnit (contracts/booking-core.openapi.json); the form still uses the
 * legacy snake_case names. Only fields that are present are sent (PATCH = partial). Core has no `code` or guest
 * threshold (extra guests start after bookingRules.standard_guests), so those stay Admin-only.
 */
const UNIT_TO_CORE: Record<string, string> = { per_night: "per_night", per_guest_night: "per_guest_night", per_booking: "per_stay" };

type Body = Record<string, unknown>;
const pick = (b: Body, ...keys: string[]) => {
  for (const k of keys) if (b[k] !== undefined) return b[k];
  return undefined;
};

export function coreSurchargeBody(body: Body, partial: boolean): Body {
  const out: Body = {};
  const set = (key: string, v: unknown, fallback?: unknown) => {
    if (v !== undefined) out[key] = v;
    else if (!partial && fallback !== undefined) out[key] = fallback;
  };
  const name = pick(body, "name");
  set("name", name === undefined ? undefined : String(name).trim(), "");
  set("ruleType", pick(body, "surcharge_type", "surchargeType", "ruleType"), "holiday");
  set("calcMethod", pick(body, "calc_mode", "calcMode", "calcMethod"), "percentage");
  const amount = pick(body, "amount");
  set("amount", amount === undefined ? undefined : Number(amount), 0);
  const unit = pick(body, "unit_scope", "unitScope", "chargeUnit");
  set("chargeUnit", unit === undefined ? undefined : (UNIT_TO_CORE[String(unit)] ?? unit), "per_night");
  const start = pick(body, "start_date", "startDate");
  set("startDate", start === undefined ? undefined : start || null, null);
  const end = pick(body, "end_date", "endDate");
  set("endDate", end === undefined ? undefined : end || null, null);
  set("applicableDaysOfWeek", pick(body, "applicable_days_of_week", "applicableDaysOfWeek"), [0, 1, 2, 3, 4, 5, 6]);
  // HS-1: classes (any branch) + optional rooms; [] = every class / every room of the classes
  set("applicableRoomClasses", pick(body, "applicable_room_classes", "applicableRoomClasses"), []);
  set("applicableRoomIds", pick(body, "applicable_room_ids", "applicableRoomIds"), []);
  set("applicableBookingTypes", pick(body, "applicable_booking_types", "applicableBookingTypes"), ["hourly", "overnight", "dayuse", "custom"]);
  const priority = pick(body, "priority");
  set("priority", priority === undefined ? undefined : Number(priority), 10);
  const active = pick(body, "is_active", "isActive");
  if (active !== undefined) out.isActive = Boolean(active);
  else if (!partial) out.isActive = true;
  const ev = pick(body, "expectedVersion", "version");
  if (partial) out.expectedVersion = Number(ev ?? 1);
  return out;
}
