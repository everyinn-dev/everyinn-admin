import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { partnerMoneyBody, partnerMoneyCoreCall, partnerMoneyHistory } from "../src/lib/partnerMoney.ts";
import { can } from "../src/lib/rbac.ts";

test("PTN-P9 body: kind, integer VND ≥ 0, reason required, expectedVersion ≥ 1", () => {
  assert.deepEqual(partnerMoneyBody({ kind: "agreed", amount: 150000, reason: " khách thêm giờ ", expectedVersion: 3 }), { kind: "agreed", amount: 150000, reason: "khách thêm giờ", expectedVersion: 3 });
  for (const bad of [
    { kind: "x", amount: 1, reason: "r", expectedVersion: 1 },
    { kind: "agreed", amount: -1, reason: "r", expectedVersion: 1 },
    { kind: "agreed", amount: 1.5, reason: "r", expectedVersion: 1 },
    { kind: "commission", amount: 1, reason: "  ", expectedVersion: 1 },
    { kind: "commission", amount: 1, reason: "r", expectedVersion: 0 },
  ]) assert.throws(() => partnerMoneyBody(bad), /không hợp lệ|lý do|phiên bản/);
});

test("PTN-P9 Core calls: agreed → PATCH booking agreedTotal; commission → partner-commission", () => {
  assert.deepEqual(partnerMoneyCoreCall("EI-1", { kind: "agreed", amount: 150000, reason: "r", expectedVersion: 2 }), {
    path: "/internal/v1/bookings/EI-1",
    body: { agreedTotal: 150000, reason: "r", expectedVersion: 2 },
  });
  assert.deepEqual(partnerMoneyCoreCall("EI-1", { kind: "commission", amount: 20000, reason: "r", expectedVersion: 2 }).path, "/internal/v1/bookings/EI-1/partner-commission");
});

test("PTN-P9 history from audit events, newest first; other events ignored", () => {
  const items = partnerMoneyHistory([
    { eventType: "BOOKING_UPDATED", actor: { name: "QL" }, payload: { partnerAgreedTotal: { before: 123000, after: 150000 }, reason: "thêm giờ" }, createdAt: "2026-12-13T01:00:00.000Z" },
    { eventType: "BOOKING_UPDATED", actor: { name: "LT" }, payload: { reason: "đổi giờ" }, createdAt: "2026-12-13T02:00:00.000Z" },
    { eventType: "BOOKING_PARTNER_COMMISSION_EDITED", actor: { name: "QL" }, payload: { commissionBefore: 15000, commissionAfter: 20000, reason: "thưởng" }, createdAt: "2026-12-13T03:00:00.000Z" },
  ]);
  assert.deepEqual(items.map((i) => [i.kind, i.before, i.after, i.by]), [["commission", 15000, 20000, "QL"], ["agreed", 123000, 150000, "QL"]]);
});

test("owner 2026-12-13 permissions: quản lí sees / edits the new features; lễ tân keeps the old screens + views door codes", () => {
  for (const p of ["partner_money.edit", "partner_sales.view", "split_stay.search", "journeys.view", "door_codes.manage", "partner_commission.view"]) {
    assert.equal(can("manager", p), true, p);
    assert.equal(can("receptionist", p), false, p);
  }
  assert.equal(can("receptionist", "staff.app"), true);
  assert.equal(can("receptionist", "housekeeping.view"), true);
  assert.equal(can("partner", "split_stay.search"), true);
  assert.equal(can("housekeeping", "housekeeping.portal"), true);
  const route = readFileSync(new URL("../src/app/api/bookings/[id]/partner-money/route.ts", import.meta.url), "utf8");
  assert.equal((route.match(/guarded\("partner_money\.edit"/g) ?? []).length, 2);
  const split = readFileSync(new URL("../src/app/api/availability/split-stay/route.ts", import.meta.url), "utf8");
  assert.match(split, /guarded\("split_stay\.search"/);
  const list = readFileSync(new URL("../src/app/api/bookings/route.ts", import.meta.url), "utf8");
  assert.match(list, /can\(staff\.role, "partner_sales\.view"\)/);
});
