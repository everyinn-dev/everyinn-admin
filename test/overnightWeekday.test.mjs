/**
 * NW-1 (owner 2026-12-05): an overnight check-in at 00:00–05:59 belongs to the previous night. The Admin promotion
 * preview (PromotionSelector → evaluatePromotion) judges weekdays and weekday × type exclusions on that night,
 * in Vietnam time whatever the device timezone — exactly like Booking Core.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePromotion } from "../src/lib/promotions.ts";
import { getLogicalStayDate } from "../src/lib/pricing.ts";

// 2026-10-23 is a Friday. ICT hour → Date
const ict = (date, hour) => new Date(Date.parse(`${date}T00:00:00Z`) + (hour - 7) * 3_600_000);
const promo = (extra) => ({
  id: "P", name: "P", code: "P", is_active: 1, usage_limit: null, used_count: 0, discount_type: "percentage", discount_value: 15,
  max_discount_amount: null, min_order_amount: 0, applicable_room_classes: [], applicable_booking_types: ["overnight"],
  applicable_loyalty_tiers: [], applicable_days_of_week: [], start_date: null, end_date: null, is_stackable_with_holiday: 1,
  exclusion_rules: [], ...extra,
});
const ctx = (checkinAt, checkoutAt) => ({ roomClass: "signature", bookingType: "overnight", checkinAt, checkoutAt, basePrice: 649000, rawSubtotal: 649000, hasHolidaySurcharge: false, memberTier: "not_member" });

test("overnight 24h shift belongs to the previous night, in VN time", () => {
  assert.equal(getLogicalStayDate(ict("2026-10-24", 0), "overnight"), "2026-10-23");
  assert.equal(getLogicalStayDate(ict("2026-10-23", 22), "overnight"), "2026-10-23");
  assert.equal(getLogicalStayDate(ict("2026-10-24", 0), "hourly"), "2026-10-24");
});

test("Friday-night promotion applies to Friday's 24h–12h shift; not to Saturday's", () => {
  const fri = promo({ applicable_days_of_week: [5] });
  assert.equal(evaluatePromotion(fri, ctx(ict("2026-10-24", 0), ict("2026-10-24", 12))).eligible, true);
  assert.equal(evaluatePromotion(fri, ctx(ict("2026-10-25", 0), ict("2026-10-25", 12))).eligible, false);
});

test("Sun–Fri promotion does not apply to Saturday's 24h shift (check-in 00:00 Sunday)", () => {
  const p = promo({ applicable_days_of_week: [0, 1, 2, 3, 4, 5] });
  assert.equal(evaluatePromotion(p, ctx(ict("2026-10-25", 0), ict("2026-10-25", 12))).eligible, false);
  assert.equal(evaluatePromotion(p, ctx(ict("2026-10-26", 0), ict("2026-10-26", 12))).eligible, true);
});

test("weekday × type exclusion (T7 × Qua đêm) is judged on the night, and the preview now checks it", () => {
  const p = promo({ exclusion_rules: [{ days: [6], bookingTypes: ["overnight"] }] });
  const sat = evaluatePromotion(p, ctx(ict("2026-10-25", 0), ict("2026-10-25", 12)));
  assert.equal(sat.eligible, false);
  assert.match(sat.reason, /Qua đêm vào T7/);
  assert.equal(evaluatePromotion(p, ctx(ict("2026-10-24", 0), ict("2026-10-24", 12))).eligible, true);
});
