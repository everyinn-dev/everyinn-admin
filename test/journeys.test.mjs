/**
 * JRN-1 — booking-journey lookup: pure helpers (labels, filters, trace pack), BFF validation, the Core call
 * (manager actor, query passthrough, ETag / 304) and the synced Booking Core contract for Journey / steps.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bookingCore, setTestFetcher } from "../src/lib/cores.ts";
import { toLegacyBookingRow } from "../src/lib/coreMappers.ts";
import { bookingRowToItem } from "../src/lib/bookingClosure.ts";
import { can } from "../src/lib/rbac.ts";
import { BffInputError } from "../src/lib/partnerBff.ts";
import { journeyIdOf, journeyListQuery } from "../src/lib/journeysBff.ts";
import {
  CHANNEL_LABEL,
  JOURNEY_CHANNELS,
  JOURNEY_STATUSES,
  SERVICE_LABEL,
  STATUS_TONE,
  STEP_SERVICES,
  STUCK_REASONS,
  STUCK_REASON_LABEL,
  bookingHref,
  defaultFilters,
  explainError,
  filtersFromParams,
  filtersToParams,
  formatDuration,
  journeyHref,
  linkedIds,
  normalizeFilters,
  requestHref,
  staySummary,
  tracePackText,
  vnClock,
  vnDay,
  vnToday,
} from "../src/lib/journeys.ts";
import { createValidator } from "./helpers/schemaValidator.mjs";
import { FakeCore } from "./helpers/fakeCore.mjs";

const doc = JSON.parse(readFileSync(new URL("../contracts/booking-core.openapi.json", import.meta.url), "utf8"));
const v = createValidator(doc);
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const manager = { id: 1, role: "manager", full_name: "Quản Lý" };

const journey = {
  id: "bj_abcDEF123456",
  channel: "web",
  status: "open",
  stage: "PAYMENT_CLAIMED",
  stageLabel: "Khách báo đã chuyển khoản",
  outcomeCode: null,
  outcomeNote: null,
  startedBy: { type: "web_guest", id: "900002", name: "Khách web" },
  partnerId: null,
  propertyId: "every-inn",
  roomId: "sig-201",
  bookingType: "overnight",
  checkinAt: "2026-12-08T07:00:00.000Z",
  checkoutAt: "2026-12-09T05:00:00.000Z",
  bookingCode: null,
  requestRef: null,
  paymentRef: "EIPAY7Q2K",
  phoneLast4: "4567",
  stepCount: 3,
  errorCount: 1,
  lastErrorCode: "PRICE_CHANGED",
  lastStepAt: "2026-12-08T03:20:00.000Z",
  alertState: "none",
  alertReasons: [],
  alertedAt: null,
  startedAt: "2026-12-08T03:00:00.000Z",
  endedAt: null,
  version: 4,
  updatedAt: "2026-12-08T03:20:00.000Z",
};

const steps = [
  { id: 1, seq: 1, at: "2026-12-08T03:00:05.000Z", service: "core", step: "HOLD_CREATED", label: "Giữ phòng", status: "ok", actor: { type: "web_guest", id: "900002", name: "Khách web" }, requestId: "req-1", clientStepId: null, durationMs: 120, httpStatus: 201, errorCode: null, message: null, payload: { holdId: "hold_1" } },
  { id: 2, seq: 2, at: "2026-12-08T03:10:00.000Z", service: "landing", step: "ERROR", label: "Lỗi", status: "error", actor: { type: null, id: null, name: null }, requestId: "req-2", clientStepId: "c-2", durationMs: null, httpStatus: 409, errorCode: "PRICE_CHANGED", message: "Giá đổi, gọi 0901234567", payload: null },
  { id: 3, seq: 3, at: "2026-12-08T03:20:00.000Z", service: "landing", step: "PAYMENT_CLAIMED", label: "Khách báo đã chuyển khoản", status: "info", actor: { type: "web_guest", id: "900002", name: null }, requestId: null, clientStepId: "c-3", durationMs: null, httpStatus: null, errorCode: null, message: null, payload: null },
];

const detail = {
  journey,
  steps,
  links: [
    { entityType: "hold", entityId: "hold_1", createdAt: "2026-12-08T03:00:05.000Z" },
    { entityType: "payment_intent", entityId: "pi_1", createdAt: "2026-12-08T03:10:00.000Z" },
  ],
  stuckReasons: ["payment_claimed_unconfirmed"],
};

// ── contract ───────────────────────────────────────────────────────────────
test("contract: sample Journey / JourneyListItem / steps / detail conform to the synced Booking Core contract", () => {
  assert.deepEqual(v.validateSchema("#/components/schemas/Journey", journey), []);
  assert.deepEqual(v.validateSchema("#/components/schemas/JourneyListItem", { ...journey, stuckReasons: null }), []);
  for (const s of steps) assert.deepEqual(v.validateSchema("#/components/schemas/JourneyStep", s), []);
  assert.deepEqual(v.validateResponse("/internal/v1/journeys/{journeyId}", "GET", 200, detail), []);
  assert.deepEqual(v.validateResponse("/internal/v1/journeys", "GET", 200, { journeys: [{ ...journey, stuckReasons: ["orphan_open"] }], nextCursor: "c1" }), []);
  // a bad sample is caught (the validator is not vacuous)
  assert.notDeepEqual(v.validateSchema("#/components/schemas/Journey", { ...journey, channel: "fax" }), []);
});

test("contract: our enums match Booking Core's", () => {
  const s = doc.components.schemas;
  assert.deepEqual([...JOURNEY_CHANNELS].sort(), [...s.JourneyChannel.enum].sort());
  assert.deepEqual([...JOURNEY_STATUSES].sort(), [...s.JourneyStatus.enum].sort());
  assert.deepEqual([...STUCK_REASONS].sort(), [...s.StuckReason.enum].sort());
  assert.deepEqual([...STEP_SERVICES].sort(), [...s.JourneyStep.properties.service.enum].sort());
  for (const c of JOURNEY_CHANNELS) assert.ok(CHANNEL_LABEL[c]);
  for (const st of JOURNEY_STATUSES) assert.ok(STATUS_TONE[st]);
  for (const r of STUCK_REASONS) assert.ok(STUCK_REASON_LABEL[r]);
  for (const sv of STEP_SERVICES) assert.ok(SERVICE_LABEL[sv]);
  assert.match(STATUS_TONE.open, /amber/);
  assert.match(STATUS_TONE.succeeded, /emerald/);
  assert.match(STATUS_TONE.failed, /rose/);
  assert.match(STATUS_TONE.cancelled, /slate/);
  assert.match(STATUS_TONE.expired, /slate/);
  const listOp = doc.paths["/internal/v1/journeys"].get;
  assert.deepEqual(listOp["x-roles"], ["manager"]);
  assert.ok(listOp["x-callers"].includes("admin-bff"));
});

// ── rbac ───────────────────────────────────────────────────────────────────
test("rbac: journeys.view is manager only", () => {
  assert.equal(can("manager", "journeys.view"), true);
  for (const role of ["receptionist", "partner", "housekeeping", undefined]) assert.equal(can(role, "journeys.view"), false);
});

// ── BFF validation ─────────────────────────────────────────────────────────
const q = (s) => journeyListQuery(new URLSearchParams(s));

test("BFF list query: whitelists and passes the known params", () => {
  assert.deepEqual(q("q=%20EI-ABC123%20&status=open&channel=partner&from=2026-12-01&to=2026-12-07&stuck=1&hasError=1&cursor=abc.123_x&evil=1"), {
    q: "EI-ABC123",
    status: "open",
    channel: "partner",
    from: "2026-12-01",
    to: "2026-12-07",
    stuck: "1",
    hasError: "1",
    cursor: "abc.123_x",
  });
  const empty = q("");
  assert.ok(Object.values(empty).every((x) => x === undefined));
  assert.equal(q("stuck=0&hasError=").stuck, undefined);
});

test("BFF list query: rejects bad input with BffInputError (→ 400)", () => {
  const bad = [
    `q=${"x".repeat(81)}`,
    "status=done",
    "channel=fax",
    "from=2026-13-01",
    "to=08/12/2026",
    "from=2026-12-08&to=2026-12-01",
    "stuck=yes",
    "hasError=true",
    "cursor=a%20b",
    `cursor=${"a".repeat(201)}`,
    "q=4567&from=2026-10-01&to=2026-12-07", // phone last 4 over > 31 days
  ];
  for (const s of bad) assert.throws(() => q(s), BffInputError, s);
  assert.equal(q(`q=${"x".repeat(80)}`).q.length, 80);
  assert.equal(q("q=4567&from=2026-11-07&to=2026-12-07").q, "4567"); // exactly 31 days
});

test("BFF journey id: bj_ + 10..40 alphanumerics", () => {
  assert.equal(journeyIdOf(" bj_abcDEF123456 "), "bj_abcDEF123456");
  for (const bad of ["", undefined, "bj_short", "bk_abcDEF123456", "bj_abc-DEF123456", `bj_${"a".repeat(41)}`, "bj_abcDEF123456/../x"]) {
    assert.throws(() => journeyIdOf(bad), BffInputError, String(bad));
  }
});

test("BFF → Core: list + detail go to Booking Core as the manager, with ETag / 304 pass-through", async () => {
  const fake = new FakeCore("booking");
  fake.on("GET", "/internal/v1/journeys", (call) =>
    call.headers.get("if-none-match") === '"j1"' ? { status: 304, headers: { etag: '"j1"' } } : { status: 200, headers: { etag: '"j1"' }, body: { journeys: [{ ...journey, stuckReasons: null }], nextCursor: null } },
  );
  fake.on("GET", /^\/internal\/v1\/journeys\/bj_[A-Za-z0-9]+$/, () => ({ status: 200, headers: { etag: '"d4"' }, body: detail }));
  setTestFetcher(() => fake);
  try {
    const list = await bookingCore.get("/internal/v1/journeys", { staff: manager, query: q("q=EIPAY7Q2K&from=2026-12-01&to=2026-12-07"), maxAttempts: 2 });
    assert.equal(list.status, 200);
    assert.equal(list.etag, '"j1"');
    assert.deepEqual(v.validateResponse("/internal/v1/journeys", "GET", 200, list.data), []);
    assert.deepEqual(fake.calls[0].query, { q: "EIPAY7Q2K", from: "2026-12-01", to: "2026-12-07" });
    assert.equal(fake.calls[0].headers.get("x-ei-actor-role"), "manager");
    assert.equal(fake.calls[0].headers.get("x-ei-caller"), "admin-bff");

    const again = await bookingCore.get("/internal/v1/journeys", { staff: manager, ifNoneMatch: '"j1"' });
    assert.equal(again.status, 304);
    assert.equal(again.data, null);

    const id = journeyIdOf("bj_abcDEF123456");
    const one = await bookingCore.get(`/internal/v1/journeys/${encodeURIComponent(id)}`, { staff: manager });
    assert.equal(one.etag, '"d4"');
    assert.equal(one.data.journey.id, id);
  } finally {
    setTestFetcher(null);
  }
});

test("BFF routes: manager gate, validation helpers, If-None-Match forwarded", () => {
  const list = src("app/api/journeys/route.ts");
  const one = src("app/api/journeys/[id]/route.ts");
  for (const s of [list, one]) {
    assert.match(s, /guarded\("journeys\.view"/);
    assert.match(s, /relay\(/);
    assert.match(s, /if-none-match/);
  }
  assert.match(list, /journeyListQuery\(/);
  assert.match(one, /journeyIdOf\(/);
});

// ── screen helpers ─────────────────────────────────────────────────────────
test("filters: default last 7 days; URL round trip; bad values fall back", () => {
  assert.deepEqual(defaultFilters("2026-12-08"), { q: "", status: "", channel: "", from: "2026-12-02", to: "2026-12-08", stuck: false, hasError: false });
  const f = { q: "YC-12", status: "failed", channel: "ai_chat", from: "2026-12-01", to: "2026-12-05", stuck: true, hasError: true };
  assert.deepEqual(filtersFromParams(filtersToParams(f), "2026-12-08"), f);
  assert.equal(filtersToParams(f, "cur1").get("cursor"), "cur1");
  assert.equal(filtersToParams(defaultFilters("2026-12-08")).has("q"), false);
  assert.deepEqual(filtersFromParams(new URLSearchParams("status=x&channel=y&from=bad&stuck=true"), "2026-12-08"), defaultFilters("2026-12-08"));
  assert.match(vnToday(Date.parse("2026-12-07T17:30:00Z")), /^2026-12-08$/); // 00:30 VN
});

test("filters: a 4-digit search is forced to ≤ 31 days with a hint; reversed ranges are swapped", () => {
  const wide = normalizeFilters({ ...defaultFilters("2026-12-08"), q: "4567", from: "2026-09-01", to: "2026-12-08" });
  assert.equal(wide.filters.from, "2026-11-08");
  assert.equal(wide.filters.to, "2026-12-08");
  assert.match(wide.hint, /31 ngày/);
  assert.doesNotThrow(() => journeyListQuery(filtersToParams(wide.filters)));
  const narrow = normalizeFilters({ ...defaultFilters("2026-12-08"), q: "4567" });
  assert.equal(narrow.filters.from, "2026-12-02");
  assert.ok(narrow.hint);
  const code = normalizeFilters({ ...defaultFilters("2026-12-08"), q: "EI-1234", from: "2026-01-01" });
  assert.equal(code.filters.from, "2026-01-01");
  assert.equal(code.hint, null);
  const rev = normalizeFilters({ ...defaultFilters("2026-12-08"), from: "2026-12-08", to: "2026-12-01" });
  assert.deepEqual([rev.filters.from, rev.filters.to], ["2026-12-01", "2026-12-08"]);
});

test("labels: error explanations, VN time, duration, stay, links", () => {
  for (const c of ["AVAILABILITY_CHANGED", "PRICE_CHANGED", "HOLD_EXPIRED", "HOLD_MISMATCH", "VERSION_CONFLICT", "PARTNER_HOLD_LIMIT", "RATE_LIMITED"]) {
    assert.ok(explainError(c, null), c);
  }
  assert.equal(explainError("WEIRD_CODE", " Core said no "), "Core said no");
  assert.equal(explainError(null, null), null);
  assert.equal(vnClock("2026-12-08T03:00:05.000Z"), "10:00:05");
  assert.equal(vnDay("2026-12-07T18:00:00.000Z"), "08/12/2026");
  assert.equal(vnClock(null), "—");
  assert.equal(formatDuration(120), "120 ms");
  assert.equal(formatDuration(2500), "2.5 s");
  assert.equal(formatDuration(null), null);
  assert.equal(staySummary(journey), "Phòng sig-201 · Qua đêm · 14:00 08/12 → 12:00 09/12");
  assert.equal(staySummary({ roomId: null, bookingType: null, checkinAt: null, checkoutAt: null }), null);
  assert.equal(journeyHref("bj_abcDEF123456"), "/ops/journeys/bj_abcDEF123456");
  assert.equal(requestHref("req_1"), "/bookings?tab=partner&request=req_1");
  assert.equal(bookingHref("EI-1"), "/bookings?search=EI-1&autoOpen=true");
  assert.deepEqual(linkedIds([...detail.links, detail.links[0]], "hold"), ["hold_1"]);
});

test("trace pack: id, channel, status, codes, one line per step — no phone beyond last 4, no messages", () => {
  const text = tracePackText(detail);
  assert.match(text, /bj_abcDEF123456/);
  assert.match(text, /Kênh: web · Trạng thái: open/);
  assert.match(text, /CK EIPAY7Q2K/);
  assert.match(text, /SĐT \*\*\*\*4567/);
  assert.match(text, /Kẹt: payment_claimed_unconfirmed/);
  const stepLines = text.split("\n").filter((l) => l.startsWith("#"));
  assert.equal(stepLines.length, steps.length);
  assert.equal(stepLines[1], "#2 | 2026-12-08T03:10:00.000Z | landing | ERROR | error | PRICE_CHANGED | 409 | - | req=req-2");
  assert.doesNotMatch(text, /0901234567|\d{8,}/);
  assert.doesNotMatch(text, /hold_1"|holdId/); // payloads are not copied
});

// ── journeyId reaches the drawer ───────────────────────────────────────────
test("journeyId: Core booking DTO → legacy row → drawer item", () => {
  const dto = {
    id: "bk-1", journeyId: "bj_abcDEF123456", propertyId: "p", roomId: "r", roomName: null, roomNumber: null, roomClass: "haven", customerId: null,
    numGuests: 1, bookingType: "hourly", checkinAt: "2026-12-08T03:00:00Z", checkoutAt: "2026-12-08T06:00:00Z", lateCheckoutHours: 0, status: "confirmed",
    guest: { phone: null, phoneDisplay: "", contactRaw: "", name: "A", instagram: null, facebook: null, zalo: null },
    pricing: { basePrice: 1, extraFee: 0, discountAmount: 0, totalPrice: 1 },
    financial: { paidAmount: 0, refundAmount: 0 }, lifecycle: {}, control: { version: 1 },
  };
  const row = toLegacyBookingRow(dto);
  assert.equal(row.journeyId, "bj_abcDEF123456");
  assert.equal(bookingRowToItem(row).journeyId, "bj_abcDEF123456");
  assert.equal(toLegacyBookingRow({ ...dto, journeyId: undefined }).journeyId, null);
});

test("entry points: nav in Sidebar + mobile nav; links in the booking drawer and the request drawer", () => {
  assert.match(src("components/layout/Sidebar.tsx"), /href: "\/ops\/journeys"/);
  const shell = src("components/layout/AdminShell.tsx");
  assert.match(shell, /href="\/ops\/journeys"/);
  assert.match(shell, /can\(staff\?\.role, "journeys\.view"\)/);
  const drawer = src("components/dashboard/BookingDetailDrawer.tsx");
  assert.match(drawer, /currentBooking\.journeyId && can\(staffRole, "journeys\.view"\)/);
  assert.match(drawer, /journeyHref\(currentBooking\.journeyId\)/);
  assert.match(src("components/partnerRequests/PartnerRequestReviewDrawer.tsx"), /journeyHref\(r\.journeyId\)/);
  // client screens never import the server-only BFF helpers
  for (const f of ["components/journeys/JourneySearch.tsx", "components/journeys/JourneyDetailView.tsx", "lib/journeys.ts"]) {
    assert.doesNotMatch(src(f), /journeysBff|partnerBff|@\/lib\/cores/, f);
  }
});
