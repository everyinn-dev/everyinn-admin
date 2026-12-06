import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createValidator } from "./helpers/schemaValidator.mjs";
import { can, homePathFor, isStaffRole, PORTAL_PERMISSIONS } from "../src/lib/rbac.ts";
import { assignBody, bulkAssignBody, extraCreateBody, extraPatchBody, housekeeperIdOf, rateBody, reportQuery, tasksQuery } from "../src/lib/housekeepingBff.ts";
import { BffInputError } from "../src/lib/partnerBff.ts";
import { addDays, formatHours, formatVnd, groupByDay, monthLabel, overlapsFor, reportAsText, shiftMonth, vnDayLabel, vnTime, vnToday } from "../src/lib/housekeeping.ts";
import { toDailyRosterItem, toGanttBooking } from "../src/lib/coreMappers.ts";

const bookingDoc = JSON.parse(readFileSync(fileURLToPath(new URL("../contracts/booking-core.openapi.json", import.meta.url)), "utf8"));
const validator = createValidator(bookingDoc);

test("rbac: housekeeper gets only its portal; manager manages; receptionist only sees the name", () => {
  assert.equal(can("housekeeping", "housekeeping.portal"), true);
  assert.equal(can("housekeeping", "staff.app"), false);
  assert.equal(can("housekeeping", "housekeeping.manage"), false);
  assert.equal(can("housekeeping", "partner.portal"), false);
  assert.equal(can("manager", "housekeeping.manage"), true);
  assert.equal(can("manager", "housekeeping.view"), true);
  assert.equal(can("receptionist", "housekeeping.view"), true);
  assert.equal(can("receptionist", "housekeeping.manage"), false);
  assert.equal(can("partner", "housekeeping.view"), false);
  assert.equal(can("manager", "housekeeping.portal"), false);
  assert.equal(isStaffRole("housekeeping"), false);
  assert.equal(homePathFor("housekeeping"), "/housekeeping");
  assert.equal(homePathFor("manager"), "/dashboard");
  assert.ok(PORTAL_PERMISSIONS.includes("housekeeping.portal"));
});

test("BFF builders: assign / bulk / extra hours / rate whitelist and validate", () => {
  assert.deepEqual(assignBody({ expectedVersion: 0, housekeeperId: 7, housekeeperName: "ignored" }), { expectedVersion: 0, housekeeperId: 7 });
  assert.deepEqual(assignBody({ expectedVersion: 2, housekeeperId: null }), { expectedVersion: 2, housekeeperId: null });
  assert.throws(() => assignBody({ housekeeperId: 7 }), BffInputError);
  assert.throws(() => housekeeperIdOf(undefined), BffInputError);
  assert.throws(() => housekeeperIdOf(0), BffInputError);
  assert.deepEqual(bulkAssignBody({ items: [{ bookingId: "EI-1", expectedVersion: 0, extra: 1 }], housekeeperId: "9" }), { items: [{ bookingId: "EI-1", expectedVersion: 0 }], housekeeperId: 9 });
  assert.throws(() => bulkAssignBody({ items: [], housekeeperId: 9 }), BffInputError);
  assert.throws(() => bulkAssignBody({ items: Array.from({ length: 31 }, (_, i) => ({ bookingId: `EI-${i}`, expectedVersion: 0 })), housekeeperId: 9 }), BffInputError);
  assert.throws(() => bulkAssignBody({ items: [{ bookingId: "x y", expectedVersion: 0 }], housekeeperId: 9 }), BffInputError);

  assert.deepEqual(extraCreateBody({ housekeeperId: 7, workDate: "2026-12-05", minutes: 90, kind: "corridor", note: "  Tầng 2 ", housekeeperName: "x" }), { housekeeperId: 7, workDate: "2026-12-05", minutes: 90, kind: "corridor", note: "Tầng 2" });
  assert.throws(() => extraCreateBody({ housekeeperId: 7, workDate: "2026-12-05", minutes: 45, kind: "corridor" }), /0,5 giờ/);
  assert.throws(() => extraCreateBody({ housekeeperId: 7, workDate: "2026-12-05", minutes: 60, kind: "other" }), /ghi chú/);
  assert.throws(() => extraCreateBody({ housekeeperId: null, workDate: "2026-12-05", minutes: 60, kind: "assist" }), BffInputError);
  assert.throws(() => extraCreateBody({ housekeeperId: 7, workDate: "05/12/2026", minutes: 60, kind: "assist" }), BffInputError);
  assert.deepEqual(extraPatchBody({ expectedVersion: 2, minutes: 120, note: "" }), { expectedVersion: 2, minutes: 120, note: null });
  assert.throws(() => extraPatchBody({ minutes: 60 }), BffInputError);

  assert.deepEqual(rateBody({ effectiveFrom: "2027-01-01", hourlyRate: 80000 }), { effectiveFrom: "2027-01-01", hourlyRate: 80000 });
  assert.throws(() => rateBody({ effectiveFrom: "2027-01-01", hourlyRate: -1 }), BffInputError);
});

test("BFF queries: a housekeeper never sends filters; staff filters are whitelisted", () => {
  const p = new URLSearchParams("from=2026-12-01&to=2026-12-07&housekeeperId=12&unassigned=1&propertyId=prop-01&evil=1");
  assert.deepEqual(tasksQuery(p, { staff: false }), { from: "2026-12-01", to: "2026-12-07", housekeeperId: undefined, unassigned: undefined, propertyId: undefined });
  assert.deepEqual(tasksQuery(p, { staff: true }), { from: "2026-12-01", to: "2026-12-07", housekeeperId: "12", unassigned: "1", propertyId: "prop-01" });
  assert.deepEqual(reportQuery(new URLSearchParams("month=2026-12&housekeeperId=3"), { staff: false }), { month: "2026-12", housekeeperId: undefined });
  assert.deepEqual(reportQuery(new URLSearchParams("month=12-2026"), { staff: true }), { month: undefined, housekeeperId: undefined });
});

test("client helpers: hours, money, VN time, grouping, overlap warning, copy text", () => {
  assert.equal(formatHours(60), "1 giờ");
  assert.equal(formatHours(90), "1,5 giờ");
  assert.equal(formatVnd(70000), "70.000đ");
  assert.equal(vnTime("2026-12-05T05:00:00.000Z"), "12:00");
  assert.equal(vnDayLabel("2026-12-05"), "T7, 05/12");
  assert.equal(vnToday(Date.parse("2026-12-05T18:00:00Z")), "2026-12-06");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(monthLabel("2026-12"), "Tháng 12/2026");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  const t = (id, start, hk, state = "planned") => ({ bookingId: id, cleaningDate: start.slice(0, 10), cleanStartAt: start, cleanEndAt: new Date(Date.parse(start) + 3600_000).toISOString(), housekeeper: hk ? { id: hk, name: "A" } : null, state });
  const list = [t("b1", "2026-12-05T05:00:00.000Z", 7), t("b2", "2026-12-04T05:00:00.000Z", 7), t("b3", "2026-12-05T05:30:00.000Z", 8), t("b4", "2026-12-05T05:30:00.000Z", 7, "void")];
  assert.deepEqual(groupByDay(list).map((g) => [g.date, g.items.length]), [["2026-12-04", 1], ["2026-12-05", 3]]);
  assert.deepEqual(overlapsFor(list, 7, { bookingId: "new", cleanStartAt: "2026-12-05T05:30:00.000Z", cleanEndAt: "2026-12-05T06:30:00.000Z" }).map((x) => x.bookingId), ["b1"]);
  assert.deepEqual(overlapsFor(list, 7, { bookingId: "new", cleanStartAt: "2026-12-05T06:00:00.000Z", cleanEndAt: "2026-12-05T07:00:00.000Z" }), []);
  const totals = { cleanings: { counted: 3, planned: 1, void: 0 }, cleaningMinutes: 180, extraMinutes: 90, totalMinutes: 270, amount: 315000, plannedMinutes: 60, plannedAmount: 70000 };
  const text = reportAsText({ month: "2026-12", rows: [{ housekeeperId: 7, name: "Chị A", ...totals }], totals });
  assert.match(text, /Chị A \| 3 \| 1,5 giờ \| 4,5 giờ \| 315\.000đ/);
});

test("mappers keep the housekeeper on Gantt / roster items; contract documents it", () => {
  const g = toGanttBooking({ id: "EI-1", roomId: "haven-101", guestName: "B", phone: "", instagram: null, facebook: null, zalo: "b", closingNote: null, note: null, bookingType: "hourly", ratePlanCode: "c", checkinAt: "x", checkoutAt: "y", occupiedUntil: "y", totalPrice: 1, status: "confirmed", version: 1, housekeeper: { id: 7, name: "Chị A" } });
  assert.deepEqual(g.housekeeper, { id: 7, name: "Chị A" });
  assert.equal(toGanttBooking({ id: "EI-2", roomId: "r", guestName: "", phone: "", instagram: null, facebook: null, zalo: null, closingNote: null, note: null, bookingType: "hourly", ratePlanCode: "c", checkinAt: "x", checkoutAt: "y", occupiedUntil: "y", totalPrice: 1, status: "confirmed", version: 1 }).housekeeper, null);
  const r = toDailyRosterItem({ id: "EI-1", roomId: "haven-101", roomName: "Haven 101", roomNumber: "101", roomClass: "haven", guestName: "B", phone: "", instagram: null, facebook: null, zalo: null, bookingType: "dayuse", ratePlanCode: "d", checkinAt: "x", checkoutAt: "y", turnoverStartAt: "y", turnoverEndAt: "z", lateCheckoutHours: 0, totalPrice: 1, remainingAmount: 0, status: "confirmed", loyaltySyncStatus: "not_applicable", loyaltyTier: null, loyaltyStep: null, closingNote: null, note: null, nextCheckin: null, createdAt: "x", createdBy: null, updatedAt: "x", version: 1, housekeeper: { id: 7, name: "Chị A" } });
  assert.deepEqual(r.housekeeper, { id: 7, name: "Chị A" });
  for (const p of ["/internal/v1/housekeeping/tasks", "/internal/v1/reports/housekeeping", "/internal/v1/housekeeping/rates", "/internal/v1/housekeeping/extra-hours", "/internal/v1/bookings/{bookingId}/housekeeping"]) {
    assert.ok(bookingDoc.paths[p], p);
  }
  assert.deepEqual(bookingDoc.paths["/internal/v1/housekeeping/tasks"].get["x-roles"], ["manager", "housekeeping"]);
  assert.deepEqual(
    validator.validateSchema("#/components/schemas/HousekeepingReport", {
      month: "2026-12", computedAt: "x", rates: [{ effectiveFrom: "2000-01-01", hourlyRate: 70000 }],
      rows: [], totals: { cleanings: { counted: 0, planned: 0, void: 0 }, cleaningMinutes: 0, extraMinutes: 0, totalMinutes: 0, amount: 0, plannedMinutes: 0, plannedAmount: 0 }, detail: null,
    }),
    [],
  );
});
