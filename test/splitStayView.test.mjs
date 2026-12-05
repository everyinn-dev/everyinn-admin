import test from "node:test";
import assert from "node:assert/strict";
import {
  formatVnLong,
  formatVnShort,
  planCopyText,
  planKindLabel,
  planPartnerAmounts,
  planSegmentsBody,
  showSplitHint,
  splitStayEligible,
  stayInstants,
  sumPartnerAmounts,
} from "../src/lib/splitStayView.ts";
import {
  changedRequestIds,
  markSeen,
  parseSeen,
  prefillFromQuery,
  prefillFromRequest,
  prefillToQuery,
  requestTimeline,
  withBaseline,
} from "../src/lib/partnerPortalView.ts";

const amounts = (list, guest, comm) => ({ listPrice: list, serviceFeeBps: 500, serviceFee: guest - list, guestTotal: guest, commissionBps: 1000, commission: comm });
const seg = (index, roomId, cls, inAt, outAt, nights, subtotal, pp) => ({
  index,
  room: { id: roomId, roomNumber: roomId.slice(-3), name: `Phòng ${roomId.slice(-3)}`, roomClass: cls, maxGuests: 2 },
  checkinAt: inAt,
  checkoutAt: outAt,
  nights,
  price: { subtotal, earlyCheckinHours: 0, lateCheckoutHours: 0, nightly: [] },
  ...(pp ? { partnerPricing: pp } : {}),
});
const plan = (totalsPp, segPp = [undefined, undefined]) => ({
  rank: 1,
  kind: "same_class",
  moves: 1,
  classChanges: 0,
  moveSummary: [{ at: "2026-12-11T05:00:00.000Z", date: "2026-12-11", fromRoomId: "hav-101", toRoomId: "hav-102" }],
  segments: [
    seg(0, "hav-101", "haven", "2026-12-10T08:00:00.000Z", "2026-12-11T05:00:00.000Z", 1, 600000, segPp[0]),
    seg(1, "hav-102", "haven", "2026-12-11T05:00:00.000Z", "2026-12-12T05:00:00.000Z", 1, 600000, segPp[1]),
  ],
  totals: { nights: 2, subtotal: 1200000, ...(totalsPp ? { partnerPricing: totalsPp } : {}) },
});

test("splitStayView: stay instants are VN time whatever the browser zone", () => {
  const h = stayInstants({ bookingType: "hourly", date: "2026-12-10", hour: 14, durationHours: 3 });
  assert.equal(h.checkinAt.toISOString(), "2026-12-10T07:00:00.000Z");
  assert.equal(h.checkoutAt.toISOString(), "2026-12-10T10:00:00.000Z");
  const o = stayInstants({ bookingType: "overnight", date: "2026-12-10", startHour: 24, earlyCheckinHours: 1, lateCheckoutHours: 2 });
  assert.equal(o.checkinAt.toISOString(), "2026-12-10T16:00:00.000Z"); // 23:00 VN
  assert.equal(o.checkoutAt.toISOString(), "2026-12-11T07:00:00.000Z"); // 14:00 VN next day
  assert.equal(o.earlyCheckinHours, 1);
  // early is capped by the shift start (21h → no early)
  assert.equal(stayInstants({ bookingType: "overnight", date: "2026-12-10", startHour: 21, earlyCheckinHours: 3 }).earlyCheckinHours, 0);
  const d = stayInstants({ bookingType: "dayuse", date: "2026-12-10", nights: 2, earlyCheckinHours: 1 });
  assert.equal(d.checkinAt.toISOString(), "2026-12-10T07:00:00.000Z"); // 14:00
  assert.equal(d.checkoutAt.toISOString(), "2026-12-12T05:00:00.000Z"); // 12:00 two days later
});

test("splitStayView: eligibility, hint, kind label", () => {
  assert.equal(splitStayEligible("dayuse", 2), true);
  assert.equal(splitStayEligible("dayuse", 1), false);
  assert.equal(splitStayEligible("overnight", 3), false);
  assert.equal(showSplitHint({ continuousAvailable: 2 }), true);
  assert.equal(showSplitHint({ continuousAvailable: 3 }), false);
  assert.equal(showSplitHint({}), false);
  assert.equal(showSplitHint(null), false);
  assert.equal(planKindLabel({ kind: "same_class" }), "Cùng hạng");
  assert.equal(planKindLabel({ kind: "mixed_class" }), "Đổi hạng");
});

test("splitStayView: partner amounts — Core totals first, else the segments summed, else none", () => {
  const core = amounts(1200000, 1260000, 126000);
  assert.deepEqual(planPartnerAmounts(plan(core)), core);
  const summed = planPartnerAmounts(plan(null, [amounts(600000, 630000, 63000), amounts(600000, 630000, 63000)]));
  assert.equal(summed.guestTotal, 1260000);
  assert.equal(summed.commission, 126000);
  assert.equal(summed.serviceFeeBps, 500);
  assert.equal(planPartnerAmounts(plan(null, [amounts(1, 2, 3), undefined])), null); // partial = unknown, never a wrong sum
  assert.equal(planPartnerAmounts(plan(null)), null); // staff view: no partner amounts
  assert.equal(sumPartnerAmounts([]), null);
});

test("splitStayView: segments body and copy text (rooms, times, prices — no guest data)", () => {
  const p = plan(null);
  assert.deepEqual(planSegmentsBody(p), [
    { roomId: "hav-101", checkinAt: "2026-12-10T08:00:00.000Z", checkoutAt: "2026-12-11T05:00:00.000Z" },
    { roomId: "hav-102", checkinAt: "2026-12-11T05:00:00.000Z", checkoutAt: "2026-12-12T05:00:00.000Z" },
  ]);
  const text = planCopyText(p, { branch: "Phan Xích Long", classLabel: (c) => c.toUpperCase() });
  assert.match(text, /Phương án ghép phòng 1 · Phan Xích Long \(Cùng hạng, đổi phòng 1 lần\)/);
  assert.match(text, /1\. Phòng 101 \(HAVEN\) · 15:00 10\/12 → 12:00 11\/12 · 1 đêm/);
  assert.match(text, /Chuyển phòng lúc 12:00 11\/12/);
  assert.match(text, /Tổng 2 đêm: 1\.200\.000đ/);
});

test("splitStayView: VN formatting", () => {
  assert.equal(formatVnShort("2026-12-10T17:30:00.000Z"), "00:30 11/12");
  assert.equal(formatVnLong("2026-12-10T17:30:00.000Z"), "00:30 11/12/2026");
  assert.equal(formatVnShort("nope"), "");
  assert.equal(formatVnLong(null), "");
});

test("partnerPortalView: badge counts only requests whose status moved since recorded", () => {
  const list = [
    { id: "a", status: "approved" },
    { id: "b", status: "pending" },
    { id: "c", status: "rejected" },
  ];
  let seen = { a: "pending", b: "pending" };
  assert.deepEqual(changedRequestIds(seen, list), ["a"]); // c never recorded → not counted
  seen = withBaseline(seen, list);
  assert.equal(seen.c, "rejected");
  assert.equal(seen.a, "pending"); // baseline never overwrites
  seen = markSeen(seen, list[0]);
  assert.deepEqual(changedRequestIds(seen, list), []);
  assert.deepEqual(parseSeen('{"x":"pending","y":3}'), { x: "pending" });
  assert.deepEqual(parseSeen("not json"), {});
  assert.deepEqual(parseSeen("[1]"), {});
  // bounded
  const many = Array.from({ length: 250 }, (_, i) => ({ id: `r${i}`, status: "pending" }));
  assert.equal(Object.keys(withBaseline({}, many)).length, 200);
});

const req = (o) => ({
  numGuests: 2,
  earlyCheckinHours: 0,
  lateCheckoutHours: 0,
  propertyId: "prop-01",
  segments: [{ room: { roomClass: "haven" } }],
  ...o,
});

test("partnerPortalView: 'Gửi lại' prefill round-trips through the query string", () => {
  const h = prefillFromRequest(req({ bookingType: "hourly", checkinAt: "2026-12-10T07:00:00.000Z", checkoutAt: "2026-12-10T11:00:00.000Z" }));
  assert.deepEqual(h, { numGuests: 2, roomClass: "haven", propertyId: "prop-01", bookingType: "hourly", date: "2026-12-10", hour: 14, durationHours: 4 });
  assert.deepEqual(prefillFromQuery(new URLSearchParams(prefillToQuery(h))), { ...h, startHour: undefined, nights: undefined, earlyCheckinHours: undefined, lateCheckoutHours: undefined });

  // 24:00 shift with 1h early → checkin 23:00 on the 10th
  const o = prefillFromRequest(req({ bookingType: "overnight", checkinAt: "2026-12-10T16:00:00.000Z", checkoutAt: "2026-12-11T05:00:00.000Z", earlyCheckinHours: 1 }));
  assert.equal(o.date, "2026-12-10");
  assert.equal(o.startHour, 24);
  // midnight shift without early: checkin is 00:00 on the 11th → the form's date is still the 10th
  const o2 = prefillFromRequest(req({ bookingType: "overnight", checkinAt: "2026-12-10T17:00:00.000Z", checkoutAt: "2026-12-11T05:00:00.000Z" }));
  assert.equal(o2.date, "2026-12-10");
  assert.equal(o2.startHour, 24);

  const d = prefillFromRequest(req({ bookingType: "dayuse", checkinAt: "2026-12-10T08:00:00.000Z", checkoutAt: "2026-12-13T05:00:00.000Z", segments: [{ room: { roomClass: "haven" } }, { room: { roomClass: "signature" } }] }));
  assert.equal(d.nights, 3);
  assert.equal(d.roomClass, undefined); // split: no single class
  assert.equal(prefillToQuery(d).includes("name"), false);

  assert.equal(prefillFromQuery(new URLSearchParams("type=weekly&date=2026-12-10")), null);
  assert.equal(prefillFromQuery(new URLSearchParams("type=dayuse&date=10/12")), null);
  const bad = prefillFromQuery(new URLSearchParams("type=dayuse&date=2026-12-10&nights=99&class=vip&prop=../x"));
  assert.equal(bad.nights, undefined);
  assert.equal(bad.roomClass, undefined);
  assert.equal(bad.propertyId, undefined);
});

test("partnerPortalView: timeline gửi → đang xử lý → kết quả", () => {
  const base = { createdAt: "2026-12-05T01:00:00.000Z", partner: { id: 7, name: "Lan" }, review: { by: null, at: null }, decision: null };
  const pending = requestTimeline({ ...base, status: "pending" });
  assert.deepEqual(pending.map((s) => s.state), ["done", "todo", "todo"]);
  const reviewing = requestTimeline({ ...base, status: "reviewing", review: { by: { id: 1, name: "Huy" }, at: "2026-12-05T02:00:00.000Z" } });
  assert.deepEqual(reviewing.map((s) => s.state), ["done", "current", "todo"]);
  assert.equal(reviewing[1].by, "Huy");
  const rejected = requestTimeline({
    ...base,
    status: "rejected",
    decision: { via: "telegram", by: { id: 1, name: "Huy" }, at: "2026-12-05T03:00:00.000Z", rejectCode: "no_room", rejectLabel: "Hết phòng", rejectReason: null },
  });
  assert.equal(rejected[2].label, "Bị từ chối");
  assert.equal(rejected[2].tone, "rose");
  assert.equal(rejected[2].by, "Huy (qua Telegram)");
  const approved = requestTimeline({ ...base, status: "approved", decision: { via: "admin", by: { id: 1, name: "Huy" }, at: "2026-12-05T03:00:00.000Z" } });
  assert.deepEqual(approved.map((s) => s.state), ["done", "done", "done"]);
  const expired = requestTimeline({ ...base, status: "expired", decision: { via: "system", by: null, at: "2026-12-06T00:00:00.000Z" } });
  assert.equal(expired[2].by, "tự động");
});
