import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createValidator } from "./helpers/schemaValidator.mjs";
import { can, homePathFor, isStaffRole, ROLE_PERMISSIONS, ROLES } from "../src/lib/rbac.ts";
import {
  approveBody,
  BffInputError,
  createRequestBody,
  listQuery,
  nudgeTelegramCard,
  partnerSearchBody,
  patchRequestBody,
  rejectBody,
  splitStayBody,
} from "../src/lib/partnerBff.ts";
import { editsSummary, formatBps, requestBucket } from "../src/lib/partnerRequests.ts";
import { toDailyRosterItem, toGanttBooking, toLegacyBookingRow } from "../src/lib/coreMappers.ts";
import { bookingRowToItem } from "../src/lib/bookingClosure.ts";
import { setTestFetcher } from "../src/lib/cores.ts";
import { setTestPartnerAssertionKey } from "../src/lib/partnerAssertion.ts";
import { buildUpsertStaffSql } from "../scripts/upsert-staff.mjs";
import { FakeCore } from "./helpers/fakeCore.mjs";

const resolve = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const bookingDoc = JSON.parse(readFileSync(resolve("../contracts/booking-core.openapi.json"), "utf8"));
const agentDoc = JSON.parse(readFileSync(resolve("../contracts/agent-core.openapi.json"), "utf8"));
const validator = createValidator(bookingDoc);

// ── PTN-1 RBAC ──────────────────────────────────────────────────────────────
test("rbac: staff keep the staff app; partner gets only the portal + split stay (default-deny)", () => {
  assert.deepEqual([...ROLES].sort(), ["housekeeping", "manager", "partner", "receptionist"]);
  assert.equal(can("manager", "staff.app"), true);
  assert.equal(can("receptionist", "staff.app"), true);
  assert.equal(can("partner", "staff.app"), false);
  assert.equal(can("partner", "partner.portal"), true);
  assert.equal(can("partner", "partner_requests.decide"), false);
  assert.equal(can("receptionist", "partner_requests.decide"), false);
  assert.equal(can("receptionist", "partner_commission.view"), false);
  assert.equal(can("manager", "partner_commission.view"), true);
  assert.equal(can("manager", "partner.portal"), false);
  // unknown / legacy roles get nothing
  assert.equal(can("admin", "staff.app"), false);
  assert.equal(can("accountant", "staff.app"), false);
  assert.equal(can(undefined, "staff.app"), false);
  assert.equal(isStaffRole("partner"), false);
  assert.equal(isStaffRole("manager"), true);
  assert.equal(homePathFor("partner"), "/partner/income");
  assert.equal(homePathFor("receptionist"), "/dashboard");
  assert.equal(homePathFor("hacker"), "/login");
  for (const perms of Object.values(ROLE_PERMISSIONS)) assert.equal(new Set(perms).size, perms.length);
});

test("upsert-staff accepts the partner role (dev admin-db 0002)", () => {
  const sql = buildUpsertStaffSql({ phone: "0909000009", passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUV", fullName: "Đối Tác A", role: "partner" });
  assert.match(sql, /'Đối Tác A', 'partner', 1/);
  assert.throws(() => buildUpsertStaffSql({ phone: "0909000009", passwordHash: "$2b$10$abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUV", fullName: "X", role: "admin" }), /Invalid role/);
});

// ── BFF whitelists ──────────────────────────────────────────────────────────
test("partner search forwards list-price fields only (no promotion / voucher / phone / custom price)", () => {
  const body = partnerSearchBody({
    bookingType: "dayuse",
    checkinAt: "2026-12-20T07:00:00Z",
    checkoutAt: "2026-12-22T05:00:00Z",
    numGuests: "2",
    propertyId: "prop-01",
    roomClass: "haven",
    applyPublicPromotions: true,
    promotionCode: "SALE",
    phone: "0912345678",
    customPrice: 1,
    voucherCode: "V1",
  });
  assert.deepEqual(Object.keys(body).sort(), ["bookingType", "checkinAt", "checkoutAt", "numGuests", "propertyId", "roomClass"].sort());
  assert.equal(body.checkinAt, "2026-12-20T07:00:00.000Z");
  assert.throws(() => partnerSearchBody({ bookingType: "custom", checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-21T07:00:00Z" }), BffInputError);
  assert.throws(() => partnerSearchBody({ bookingType: "hourly", checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-20T06:00:00Z" }), /phải sau/);
});

test("split-stay body: day-use, property required, segments validated", () => {
  const plan = splitStayBody({ propertyId: "prop-01", checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-23T05:00:00Z", maxMoves: 9, roomClass: "x" });
  assert.equal(plan.bookingType, "dayuse");
  assert.equal(plan.maxMoves, 3);
  assert.equal(plan.roomClass, undefined);
  assert.throws(() => splitStayBody({ checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-23T05:00:00Z" }), /chọn cơ sở/);
  assert.throws(
    () => splitStayBody({ propertyId: "prop-01", checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-23T05:00:00Z", segments: [{ roomId: "haven-101", checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-23T05:00:00Z" }] }),
    /2 đến 4 chặng/,
  );
});

test("create request: one room or a split stay, guest name required, expectedGuestTotal forwarded", () => {
  const one = createRequestBody({ roomId: "haven-101", bookingType: "overnight", checkinAt: "2026-12-20T14:00:00Z", checkoutAt: "2026-12-21T05:00:00Z", guest: { name: " Khách A ", phone: "0912345678", extra: 1 }, note: "x", expectedGuestTotal: 546000, status: "confirmed" });
  assert.equal(one.roomId, "haven-101");
  assert.deepEqual(one.guest, { name: "Khách A", phone: "0912345678" });
  assert.equal(one.expectedGuestTotal, 546000);
  assert.equal(one.status, undefined);
  const split = createRequestBody({
    propertyId: "prop-01",
    roomId: "haven-101",
    checkinAt: "2026-12-20T07:00:00Z",
    checkoutAt: "2026-12-22T05:00:00Z",
    segments: [
      { roomId: "haven-101", checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-21T05:00:00Z" },
      { roomId: "haven-201", checkinAt: "2026-12-21T05:00:00Z", checkoutAt: "2026-12-22T05:00:00Z" },
    ],
    guest: { name: "B", zalo: "b.zalo" },
  });
  assert.equal(split.roomId, undefined);
  assert.equal(split.bookingType, "dayuse");
  assert.equal(split.segments.length, 2);
  assert.throws(() => createRequestBody({ roomId: "haven-101", checkinAt: "2026-12-20T07:00:00Z", checkoutAt: "2026-12-21T07:00:00Z", guest: {} }), /tên khách/);
});

test("patch / approve / reject bodies require expectedVersion; reject 'other' needs a reason", () => {
  assert.deepEqual(patchRequestBody({ expectedVersion: 3, numGuests: 4 }), { expectedVersion: 3, numGuests: 4 });
  assert.throws(() => patchRequestBody({ numGuests: 4 }), /expectedVersion/);
  assert.deepEqual(approveBody({ expectedVersion: 2, status: "pending", closingNote: " ok " }), { expectedVersion: 2, status: "pending", closingNote: "ok" });
  assert.deepEqual(approveBody({ expectedVersion: 2, status: "cancelled" }), { expectedVersion: 2 });
  assert.deepEqual(rejectBody({ expectedVersion: 1, reasonCode: "no_room" }), { expectedVersion: 1, reasonCode: "no_room" });
  assert.throws(() => rejectBody({ expectedVersion: 1, reasonCode: "other" }), /nhập lý do/);
  assert.throws(() => rejectBody({ expectedVersion: 1, reasonCode: "nope" }), /chọn lý do/);
});

test("list query: partnerId only for staff; unknown status falls back to all", () => {
  const p = new URLSearchParams("status=open&partnerId=501&before=2026-12-01T00:00:00Z|brq_1");
  assert.deepEqual(listQuery(p, { staff: true }), { status: "open", before: "2026-12-01T00:00:00Z|brq_1", partnerId: "501", limit: "30" });
  assert.equal(listQuery(p, { staff: false }).partnerId, undefined);
  assert.equal(listQuery(new URLSearchParams("status=drop"), { staff: true }).status, "all");
});

test("Telegram nudge: posts to agent-core AdminApi as the actor; a failure never throws", async () => {
  const agent = new FakeCore("agent");
  agent.on("POST", /\/internal\/v1\/partner-requests\/[^/]+\/sync$/, () => ({ status: 200, body: { card: "sent" } }));
  setTestFetcher(() => agent);
  setTestPartnerAssertionKey("test-partner-assertion-key"); // PTN-P: role partner → signed assertion header
  try {
    await nudgeTelegramCard({ id: 501, role: "partner", full_name: "Đối Tác A" }, "brq_1");
    assert.equal(agent.calls.length, 1);
    assert.equal(agent.calls[0].path, "/internal/v1/partner-requests/brq_1/sync");
    assert.equal(agent.calls[0].headers["x-ei-actor-role"], "partner");
    assert.match(agent.calls[0].headers["x-ei-partner-assertion"], /^v1\./);
    setTestFetcher(() => ({ fetch: async () => { throw new Error("down"); } }));
    await nudgeTelegramCard({ id: 1, role: "manager", full_name: "QL" }, "brq_2"); // resolves
  } finally {
    setTestFetcher(null);
    setTestPartnerAssertionKey(undefined);
  }
});

test("agent-core contract: the sync operation is the only one open to partners", () => {
  const open = [];
  for (const [p, ops] of Object.entries(agentDoc.paths)) for (const [m, op] of Object.entries(ops)) if (op["x-roles"]?.includes("partner")) open.push(`${m.toUpperCase()} ${p}`);
  assert.deepEqual(open, ["POST /internal/v1/partner-requests/{requestId}/sync"]);
});

// ── Mappers: channel + partner reach every booking surface ─────────────────
const attribution = {
  partnerId: 501,
  name: "Đối Tác A",
  requestId: "brq_1",
  requestRef: "YC-261220-ABCD",
  source: "request",
  holdId: null,
  segmentIndex: 0,
  segmentCount: 2,
  listPrice: 620000,
  serviceFeeBps: 500,
  serviceFee: 31000,
  guestTotal: 651000,
  commissionBps: 1000,
  commission: 65000,
  commissionManual: false,
  commissionReason: null,
  commissionEditedBy: null,
  commissionEditedAt: null,
  commissionStatus: "provisional",
};

test("Booking Core contract: PartnerAttribution / PartnerChip / BookingRequest schemas validate the shapes Admin reads", () => {
  assert.deepEqual(validator.validateSchema("#/components/schemas/PartnerAttribution", attribution), []);
  assert.deepEqual(validator.validateSchema("#/components/schemas/PartnerChip", { partnerId: 501, name: "A", requestRef: "YC-1", segmentIndex: 1, segmentCount: 2 }), []);
  assert.ok(bookingDoc.paths["/internal/v1/booking-requests"].post, "create");
  assert.ok(bookingDoc.paths["/internal/v1/booking-requests/{requestId}/approve"].post, "approve");
  assert.ok(bookingDoc.paths["/internal/v1/reports/partner-commissions"].get, "report");
  assert.deepEqual(bookingDoc.paths["/internal/v1/booking-requests"].post["x-roles"], ["partner"]);
});

test("mappers keep channel + partner (list row → drawer item, gantt, roster)", () => {
  const row = toLegacyBookingRow({
    id: "EI-1",
    propertyId: "prop-01",
    roomId: "haven-101",
    roomName: "Haven 101",
    roomNumber: "101",
    roomClass: "haven",
    customerId: null,
    channel: "partner",
    partner: attribution,
    guest: { phone: null, phoneDisplay: "", contactRaw: "ZL:b", name: "B", instagram: null, facebook: null, zalo: "b" },
    numGuests: 2,
    bookingType: "dayuse",
    ratePlanCode: "day",
    checkinAt: "2026-12-20T07:00:00Z",
    checkoutAt: "2026-12-21T05:00:00Z",
    occupiedUntil: "2026-12-21T06:00:00Z",
    earlyCheckinHours: 0,
    lateCheckoutHours: 0,
    status: "confirmed",
    source: "admin",
    note: null,
    closingNote: null,
    pricing: { basePrice: 620000, holidaySurcharge: 0, extraGuestFee: 0, extraFee: 0, incidentalFee: 31000, discountAmount: 0, totalPrice: 651000 },
    promotion: null,
    loyalty: { syncStatus: "not_applicable" },
    financial: { isDeposit: false, depositAmount: 0, paidAmount: 0, remainingAmount: 651000, depositStatus: "none" },
    lifecycle: {},
    control: { createdAt: "2026-12-05T00:00:00Z", createdBy: { id: 7, name: "QL" }, updatedAt: "2026-12-05T00:00:00Z", updatedBy: null, version: 1 },
  });
  assert.equal(row.channel, "partner");
  assert.equal(row.partner.commission, 65000);
  const item = bookingRowToItem(row);
  assert.equal(item.channel, "partner");
  assert.equal(item.partner.requestRef, "YC-261220-ABCD");
  const g = toGanttBooking({ id: "EI-1", roomId: "haven-101", guestName: "B", phone: "", instagram: null, facebook: null, zalo: "b", closingNote: null, note: null, bookingType: "dayuse", ratePlanCode: "day", checkinAt: "x", checkoutAt: "y", occupiedUntil: "y", totalPrice: 1, status: "confirmed", version: 1, channel: "partner", partner: { partnerId: 501, name: "A", requestRef: "YC-1", segmentIndex: 0, segmentCount: 1 } });
  assert.equal(g.partner.name, "A");
  assert.equal(toGanttBooking({ id: "EI-2", roomId: "r", guestName: "", phone: "", instagram: null, facebook: null, zalo: null, closingNote: null, note: null, bookingType: "hourly", ratePlanCode: "c", checkinAt: "x", checkoutAt: "y", occupiedUntil: "y", totalPrice: 1, status: "confirmed", version: 1 }).partner, null);
  const r = toDailyRosterItem({ id: "EI-1", roomId: "haven-101", roomName: "Haven 101", roomNumber: "101", roomClass: "haven", guestName: "B", phone: "", instagram: null, facebook: null, zalo: null, bookingType: "dayuse", ratePlanCode: "d", checkinAt: "x", checkoutAt: "y", turnoverStartAt: "y", turnoverEndAt: "z", lateCheckoutHours: 0, totalPrice: 1, remainingAmount: 0, status: "confirmed", loyaltySyncStatus: "not_applicable", loyaltyTier: null, loyaltyStep: null, closingNote: null, note: null, nextCheckin: null, createdAt: "x", createdBy: null, updatedAt: "x", version: 1, channel: "partner", partner: { partnerId: 501, name: "A", requestRef: "YC-1", segmentIndex: 0, segmentCount: 1 } });
  assert.equal(r.partner.partnerId, 501);
});

test("request helpers: bps label, buckets, owner edits vs the partner's original", () => {
  assert.equal(formatBps(500), "5%");
  assert.equal(formatBps(1250), "12.5%");
  assert.equal(requestBucket("reviewing"), "open");
  assert.equal(requestBucket("approved"), "created");
  assert.equal(requestBucket("expired"), "closed");
  const base = {
    edited: true,
    numGuests: 3,
    guest: { name: "A", phone: null },
    note: null,
    pricing: { guestTotal: 1400000 },
    segments: [{ room: { id: "haven-201" }, checkinAt: "a", checkoutAt: "b" }],
    original: { numGuests: 2, guest: { name: "A", phone: null }, note: null, guestTotal: 1302000, segments: [{ roomId: "haven-101", checkinAt: "a", checkoutAt: "b" }] },
  };
  const edits = editsSummary(base);
  assert.equal(edits.length, 3);
  assert.match(edits[0], /Phòng/);
  assert.match(edits[2], /1\.302\.000đ → 1\.400\.000đ/);
  assert.deepEqual(editsSummary({ ...base, edited: false }), []);
});

test("bell + popup open /partner-requests: partner requests only, no bookings list", () => {
  const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
  assert.match(src("components/layout/Topbar.tsx"), /href="\/partner-requests"/);
  assert.match(src("components/partnerRequests/PartnerRequestsModal.tsx"), /router\.push\(`\/partner-requests\?request=/);
  assert.match(src("components/partnerRequests/PartnerRequestsModal.tsx"), /pathname === "\/partner-requests"/);
  const page = src("app/partner-requests/PartnerRequestsPage.tsx");
  assert.match(page, /PartnerRequestsTab/);
  assert.doesNotMatch(page, /BookingsListClient/);
});
