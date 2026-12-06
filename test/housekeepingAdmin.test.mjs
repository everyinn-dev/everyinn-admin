import test from "node:test";
import assert from "node:assert/strict";
import {
  bulkOverlapWarning,
  conflictIds,
  errorText,
  hoursToMinutes,
  isHousekeepingDisabled,
  mergeReportRows,
  minutesToHoursInput,
  monthBounds,
  overlapWarning,
  parseRate,
  rangeDays,
  rateChangeNote,
  rateOnDate,
  tabOf,
  taskRangeError,
} from "../src/lib/housekeepingAdmin.ts";

const task = (id, roomNumber, start, hk = null, state = "planned") => ({
  bookingId: id,
  room: { id: `r-${roomNumber}`, name: null, roomNumber, roomClass: "haven", propertyId: "prop-01", propertyName: null },
  bookingType: "hourly",
  checkinAt: start,
  checkoutAt: start,
  cleanStartAt: start,
  cleanEndAt: new Date(Date.parse(start) + 3600_000).toISOString(),
  cleaningDate: start.slice(0, 10),
  bookingStatus: "confirmed",
  state,
  minutes: 60,
  numGuests: 2,
  guestName: "Khách",
  housekeeper: hk,
  assignmentVersion: hk ? 1 : 0,
});

test("tabOf falls back to Phân công", () => {
  assert.equal(tabOf("report"), "report");
  assert.equal(tabOf("rates"), "rates");
  assert.equal(tabOf("nope"), "assign");
  assert.equal(tabOf(null), "assign");
});

test("task range: 1..62 days inclusive", () => {
  assert.equal(rangeDays("2026-12-01", "2026-12-07"), 7);
  assert.equal(taskRangeError("2026-12-01", "2026-12-01"), null);
  assert.equal(taskRangeError("2026-12-01", "2027-01-31"), null); // 62 days
  assert.match(taskRangeError("2026-12-01", "2027-02-01"), /62/);
  assert.match(taskRangeError("2026-12-05", "2026-12-04"), /trước/);
  assert.match(taskRangeError("", "2026-12-04"), /hợp lệ/);
});

test("monthBounds handles month lengths and leap years", () => {
  assert.deepEqual(monthBounds("2026-02"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(monthBounds("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(monthBounds("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
});

test("hours input: 0,5..12 in steps of 0,5", () => {
  assert.equal(hoursToMinutes("1,5"), 90);
  assert.equal(hoursToMinutes("1.5"), 90);
  assert.equal(hoursToMinutes("0,5"), 30);
  assert.equal(hoursToMinutes("12"), 720);
  assert.equal(hoursToMinutes("0"), null);
  assert.equal(hoursToMinutes("12,5"), null);
  assert.equal(hoursToMinutes("1,25"), null);
  assert.equal(hoursToMinutes("abc"), null);
  assert.equal(minutesToHoursInput(90), "1,5");
  assert.equal(minutesToHoursInput(120), "2");
});

test("rate input accepts VN thousands separators", () => {
  assert.equal(parseRate("70.000"), 70000);
  assert.equal(parseRate("75 000đ"), 75000);
  assert.equal(parseRate("0"), 0);
  assert.equal(parseRate("-5"), null);
  assert.equal(parseRate("20.000.000"), null);
  assert.equal(parseRate(""), null);
});

test("report rows: active accounts without work appear with zeros; account names win", () => {
  const zero = { cleanings: { counted: 0, planned: 0, void: 0 }, cleaningMinutes: 0, extraMinutes: 0, totalMinutes: 0, amount: 0, plannedMinutes: 0, plannedAmount: 0 };
  const rows = mergeReportRows(
    { rows: [{ housekeeperId: 2, name: "Old name", ...zero, amount: 140000, cleanings: { counted: 2, planned: 0, void: 0 } }, { housekeeperId: 9, name: "Đã nghỉ", ...zero }] },
    [
      { id: 2, name: "Bình", login: "binh", isActive: true },
      { id: 3, name: "An", login: "an", isActive: true },
      { id: 4, name: "Khoá", login: "khoa", isActive: false },
    ],
  );
  assert.deepEqual(
    rows.map((r) => [r.housekeeperId, r.name, r.amount, r.hasAccount]),
    [
      [3, "An", 0, true],
      [2, "Bình", 140000, true],
      [9, "Đã nghỉ", 0, false],
    ],
  );
});

test("overlap warnings name the clashing room", () => {
  const hk = { id: 7, name: "An" };
  const tasks = [task("b1", "101", "2026-12-05T05:00:00.000Z", hk), task("b2", "102", "2026-12-05T05:30:00.000Z"), task("b3", "103", "2026-12-05T08:00:00.000Z")];
  assert.match(overlapWarning(tasks, 7, tasks[1]), /101 \(12:00–13:00\)/);
  assert.equal(overlapWarning(tasks, 7, tasks[2]), null);
  assert.equal(overlapWarning(tasks, 8, tasks[1]), null);
  // void cleanings never clash
  const voided = [task("b1", "101", "2026-12-05T05:00:00.000Z", hk, "void"), tasks[1]];
  assert.equal(overlapWarning(voided, 7, tasks[1]), null);
  // bulk: two selected cleanings that overlap each other
  const free = [task("c1", "201", "2026-12-05T05:00:00.000Z"), task("c2", "202", "2026-12-05T05:30:00.000Z"), task("c3", "203", "2026-12-05T09:00:00.000Z")];
  assert.match(bulkOverlapWarning(free, 7, [free[0], free[1]]), /201|202/);
  assert.equal(bulkOverlapWarning(free, 7, [free[0], free[2]]), null);
});

test("error helpers read the BFF error body", () => {
  assert.deepEqual(conflictIds({ error: "x", code: "VERSION_CONFLICT", details: { bookingIds: ["a", "b", 3] } }), ["a", "b"]);
  assert.deepEqual(conflictIds(null), []);
  assert.equal(errorText({ error: "Đơn đã huỷ" }, "fallback"), "Đơn đã huỷ");
  assert.equal(errorText({ error: { message: "core msg" } }, "fallback"), "core msg");
  assert.equal(errorText(null, "fallback"), "fallback");
  assert.equal(isHousekeepingDisabled(404, { code: "HOUSEKEEPING_DISABLED" }), true);
  assert.equal(isHousekeepingDisabled(404, { code: "NOT_FOUND" }), false);
});

test("rates: rate in force and the note for a past effective date", () => {
  const rates = [
    { effectiveFrom: "2026-12-10", hourlyRate: 80000 },
    { effectiveFrom: "2000-01-01", hourlyRate: 70000 },
  ];
  assert.equal(rateOnDate(rates, "2026-12-09"), 70000);
  assert.equal(rateOnDate(rates, "2026-12-10"), 80000);
  assert.equal(rateOnDate(rates, "1999-12-31"), null);
  assert.equal(rateChangeNote("2026-12-01", "2026-12-05").tone, "amber");
  assert.equal(rateChangeNote("2026-12-05", "2026-12-05").tone, "slate");
});
