import test from "node:test";
import assert from "node:assert/strict";
import { calculatePrice, matchesBookingType } from "../src/lib/pricing.ts";
import { evaluatePromotion } from "../src/lib/promotions.ts";

const samplePricingRules = [
  {
    id: 1,
    room_class: "haven",
    booking_type: "combo3h",
    base_duration_hours: 3,
    base_price: 350000,
    extra_hour_fee: 50000,
    is_active: 1,
  },
  {
    id: 2,
    room_class: "haven",
    booking_type: "overnight",
    base_price: 600000,
    extra_hour_fee: 50000,
    is_active: 1,
  },
  {
    id: 3,
    room_class: "haven",
    booking_type: "dayroom",
    base_price: 850000,
    extra_hour_fee: 50000,
    is_active: 1,
  },
];

test("matchesBookingType correctly bridges catalog rate plan codes to form booking types", () => {
  assert.equal(matchesBookingType("combo3h", "hourly"), true);
  assert.equal(matchesBookingType("combo6h", "hourly"), true);
  assert.equal(matchesBookingType("hourly", "hourly"), true);
  assert.equal(matchesBookingType("dayroom", "dayuse"), true);
  assert.equal(matchesBookingType("dayuse", "dayuse"), true);
  assert.equal(matchesBookingType("overnight", "overnight"), true);

  assert.equal(matchesBookingType("combo3h", "overnight"), false);
  assert.equal(matchesBookingType("dayroom", "hourly"), false);
});

test("calculatePrice succeeds for hourly booking with combo3h rule", () => {
  const checkin = new Date("2026-11-05T14:00:00");
  const checkout = new Date("2026-11-05T17:00:00");

  const pricing = calculatePrice({
    bookingType: "hourly",
    roomClass: "haven",
    checkinAt: checkin,
    checkoutAt: checkout,
    pricingRules: samplePricingRules,
    surchargeRules: [],
  });

  assert.equal(pricing.basePrice, 350000);
  assert.equal(pricing.extraHours, 0);
  assert.equal(pricing.totalPrice, 350000);
});

test("calculatePrice succeeds for dayuse booking with dayroom rule", () => {
  const checkin = new Date("2026-11-05T15:00:00");
  const checkout = new Date("2026-11-06T12:00:00");

  const pricing = calculatePrice({
    bookingType: "dayuse",
    roomClass: "haven",
    checkinAt: checkin,
    checkoutAt: checkout,
    pricingRules: samplePricingRules,
    surchargeRules: [],
  });

  assert.equal(pricing.basePrice, 850000);
  assert.equal(pricing.nightsCount, 1);
  assert.equal(pricing.totalPrice, 850000);
});

test("evaluatePromotion applies to hourly booking when applicable_booking_types is empty or includes hourly", () => {
  const checkin = new Date("2026-11-05T14:00:00");
  const checkout = new Date("2026-11-05T17:00:00");

  const promoGlobal = {
    id: "PROMO-FALL",
    name: "Mùa Thu Vàng",
    code: "THUVANG",
    discount_type: "percentage",
    discount_value: 10,
    min_order_amount: 0,
    applicable_room_classes: [],
    applicable_booking_types: [],
    applicable_loyalty_tiers: [],
    applicable_days_of_week: [0, 1, 2, 3, 4, 5, 6],
    is_active: 1,
    used_count: 0,
  };

  const evalGlobal = evaluatePromotion(promoGlobal, {
    roomClass: "haven",
    bookingType: "hourly",
    checkinAt: checkin,
    checkoutAt: checkout,
    basePrice: 350000,
    rawSubtotal: 350000,
    memberTier: "new",
  });

  assert.equal(evalGlobal.eligible, true);
  assert.equal(evalGlobal.discountAmount, 35000);

  const promoHourlySpecific = {
    ...promoGlobal,
    id: "PROMO-HOURLY-ONLY",
    applicable_booking_types: ["hourly"],
  };

  const evalHourly = evaluatePromotion(promoHourlySpecific, {
    roomClass: "haven",
    bookingType: "hourly",
    checkinAt: checkin,
    checkoutAt: checkout,
    basePrice: 350000,
    rawSubtotal: 350000,
    memberTier: "new",
  });

  assert.equal(evalHourly.eligible, true);

  const promoOvernightOnly = {
    ...promoGlobal,
    id: "PROMO-OVERNIGHT-ONLY",
    applicable_booking_types: ["overnight"],
  };

  const evalOvernightMismatch = evaluatePromotion(promoOvernightOnly, {
    roomClass: "haven",
    bookingType: "hourly",
    checkinAt: checkin,
    checkoutAt: checkout,
    basePrice: 350000,
    rawSubtotal: 350000,
    memberTier: "new",
  });

  assert.equal(evalOvernightMismatch.eligible, false);
  assert.match(evalOvernightMismatch.reason, /Chỉ áp dụng cho hình thức/);
});


// ───────────── RP-3: per-room list prices ─────────────

test("RP-3: a room rule wins over the class rule for that room only; other rooms keep the class rule", () => {
  const rules = [
    ...samplePricingRules,
    // room-specific rules sit after the class rules (as /api/pricing-rules returns them)
    { ...samplePricingRules[0], id: 100001, room_id: "haven-301", base_price: 399000 },
    { ...samplePricingRules[1], id: 100002, room_id: "haven-301", base_price: 649000 },
  ];
  const base = { checkinAt: new Date("2026-11-05T14:00:00"), checkoutAt: new Date("2026-11-05T17:00:00"), roomClass: "haven", pricingRules: rules, surchargeRules: [] };

  assert.equal(calculatePrice({ ...base, bookingType: "hourly", roomId: "haven-301" }).basePrice, 399000);
  assert.equal(calculatePrice({ ...base, bookingType: "hourly", roomId: "haven-101" }).basePrice, 350000);
  // no roomId (older callers) → class rule, never a room rule
  assert.equal(calculatePrice({ ...base, bookingType: "hourly" }).basePrice, 350000);

  const night = { ...base, bookingType: "overnight", checkinAt: new Date("2026-11-05T21:00:00"), checkoutAt: new Date("2026-11-06T09:00:00") };
  assert.equal(calculatePrice({ ...night, roomId: "haven-301" }).basePrice, 649000);
  assert.equal(calculatePrice({ ...night, roomId: "haven-201" }).basePrice, 600000);

  // a plan without a room rule falls back to the class rule for that room too
  const day = { ...base, bookingType: "dayuse", checkinAt: new Date("2026-11-05T15:00:00"), checkoutAt: new Date("2026-11-06T12:00:00") };
  assert.equal(calculatePrice({ ...day, roomId: "haven-301" }).basePrice, 850000);

  // class rules are not shadowed even when the room rule comes first in the list
  const reordered = [rules[3], ...samplePricingRules];
  assert.equal(calculatePrice({ ...base, pricingRules: reordered, bookingType: "hourly", roomId: "haven-101" }).basePrice, 350000);
});

test("RP-3: evaluatePromotion rejects a room-limited promotion for another room", () => {
  const promo = {
    id: "PROMO-S00",
    name: "Studio S00",
    discount_type: "fixed_amount",
    discount_value: 50000,
    min_order_amount: 0,
    applicable_room_classes: ["premier"],
    applicable_room_ids: ["premier-pre00", "premier-pre01"],
    applicable_booking_types: [],
    applicable_loyalty_tiers: [],
    applicable_days_of_week: [0, 1, 2, 3, 4, 5, 6],
    is_active: 1,
    used_count: 0,
    usage_limit: null,
  };
  const ctx = { roomClass: "premier", bookingType: "hourly", checkinAt: new Date("2026-11-05T14:00:00"), checkoutAt: new Date("2026-11-05T17:00:00"), basePrice: 500000, memberTier: "new" };

  assert.equal(evaluatePromotion(promo, { ...ctx, roomId: "premier-pre00" }).eligible, true);
  const other = evaluatePromotion(promo, { ...ctx, roomId: "premier-pre02", roomLabels: { "premier-pre00": "PRE00", "premier-pre01": "PRE01" } });
  assert.equal(other.eligible, false);
  assert.equal(other.reason, "Chỉ áp dụng cho phòng PRE00, PRE01.");
  // caller without a room (older screens) keeps the old behaviour; Core re-checks on the quote
  assert.equal(evaluatePromotion(promo, ctx).eligible, true);
  // empty list = every room of the class
  assert.equal(evaluatePromotion({ ...promo, applicable_room_ids: [] }, { ...ctx, roomId: "premier-pre02" }).eligible, true);
});

test("RP-3: /api/pricing-rules room rules — class rule cloned per room rate, only while Core prices by room", async () => {
  const { toLegacyRoomPricingRules } = await import("../src/lib/coreMappers.ts");
  const rule = (id, roomClass, ratePlanCode, basePrice, propertyId = "prop-01") => ({ id, propertyId, roomClass, ratePlanCode, basePrice, extraHourFee: 50000, isActive: true, version: 1, updatedAt: "2026-11-30T00:00:00.000Z" });
  const room = (id, roomClass, propertyId = "prop-01") => ({ id, propertyId, roomNumber: id.split("-")[1], name: id, roomClass, floor: 1, areaSqm: null, maxGuests: 2, sortOrder: 1, isActive: true, version: 1 });
  const catalog = {
    catalogVersion: 3,
    rooms: [room("haven-301", "haven"), room("haven-101", "haven"), room("premier-pre00", "premier", "prop-02")],
    rateRules: [rule(1, "haven", "combo3h", 350000), rule(2, "haven", "overnight", 600000), rule(3, "premier", "overnight", 900000, "prop-02")],
    roomRates: [
      { id: "rr_1", propertyId: "prop-01", roomId: "haven-301", ratePlanCode: "overnight", basePrice: 649000, version: 1 },
      { id: "rr_2", propertyId: "prop-02", roomId: "premier-pre00", ratePlanCode: "overnight", basePrice: 990000, version: 1 },
      { id: "rr_3", propertyId: "prop-01", roomId: "ghost-999", ratePlanCode: "overnight", basePrice: 1, version: 1 },
    ],
    bookingRules: {},
    hourlyCheckinSlots: { slots: [] },
    inventoryPolicy: {},
  };

  assert.deepEqual(toLegacyRoomPricingRules(catalog, "prop-01"), []); // switch absent = class prices
  assert.deepEqual(toLegacyRoomPricingRules({ ...catalog, roomPricing: { enabled: false } }, "prop-01"), []);

  const roomRules = toLegacyRoomPricingRules({ ...catalog, roomPricing: { enabled: true } }, "prop-01");
  assert.deepEqual(
    roomRules.map((r) => [r.room_id, r.room_class, r.booking_type, r.base_price, r.extra_hour_fee]),
    [
      ["haven-301", "haven", "overnight", 649000, 50000],
      ["premier-pre00", "premier", "overnight", 990000, 50000],
    ],
  );
  assert.ok(roomRules.every((r) => r.id > 100000));
});

test("RP-6: a 3-night day stay only partly covered is still eligible, discounted on the covered nights", () => {
  const promo = {
    id: "PROMO-END", name: "Hết hạn giữa kỳ", code: null, discount_type: "percentage", discount_value: 10, min_order_amount: 0,
    applicable_room_classes: [], applicable_booking_types: [], applicable_loyalty_tiers: [], applicable_days_of_week: [],
    end_date: "2026-10-13", is_active: 1, used_count: 0,
  };
  const ctx = (from, to) => ({
    roomClass: "signature", bookingType: "dayuse", checkinAt: new Date(`${from}T15:00:00`), checkoutAt: new Date(`${to}T12:00:00`),
    basePrice: 3 * 799000, memberTier: "new",
  });
  const partial = evaluatePromotion(promo, ctx("2026-10-12", "2026-10-15"));
  assert.equal(partial.eligible, true);
  assert.equal(partial.discountAmount, 159800);
  assert.deepEqual([partial.coveredNights, partial.totalNights], [2, 3]);
  const none = evaluatePromotion(promo, ctx("2026-10-14", "2026-10-17"));
  assert.equal(none.eligible, false);
  const weekdays = evaluatePromotion({ ...promo, end_date: null, applicable_days_of_week: [1, 2, 3, 4] }, ctx("2026-10-15", "2026-10-18"));
  assert.equal(weekdays.eligible, true); // Thursday night only
  assert.equal(weekdays.coveredNights, 1);
  const whole = evaluatePromotion({ ...promo, end_date: null }, ctx("2026-10-12", "2026-10-15"));
  assert.equal(whole.discountAmount, 239700);
  assert.equal(whole.coveredNights, undefined);
});
