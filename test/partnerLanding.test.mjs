import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homePathFor } from "../src/lib/rbac.ts";
import { normalizeVnPhone, phoneCheck, safeEqual } from "../src/lib/partnerPhone.ts";
import { addMonths, defaultIncomeRange, incomeRangeError, monthSpan, recentMonths, vnMonthOf } from "../src/lib/partnerIncome.ts";
import { BffInputError, incomeQuery } from "../src/lib/partnerBff.ts";
import { hasServiceFee, holdStateLabel } from "../src/lib/partnerRequests.ts";
import { buildUpsertStaffSql, normalizeVnPhone as scriptNormalize } from "../scripts/upsert-staff.mjs";

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// ── phone normalization ────────────────────────────────────────────────────
test("normalizeVnPhone: digits only, 84 → 0, 9–11 digits", () => {
  assert.equal(normalizeVnPhone("0901234567"), "0901234567");
  assert.equal(normalizeVnPhone("+84 90 123 4567"), "0901234567");
  assert.equal(normalizeVnPhone("84901234567"), "0901234567");
  assert.equal(normalizeVnPhone("090.123.4567"), "0901234567");
  assert.equal(normalizeVnPhone("901234567"), "0901234567");
  assert.equal(normalizeVnPhone("845123456"), "0845123456"); // 9 digits starting 84 = a mobile without its 0, not a country code
  assert.equal(normalizeVnPhone("02838123456"), "02838123456"); // 11-digit landline
  assert.equal(normalizeVnPhone("8402838123456"), null); // 13 digits
  assert.equal(normalizeVnPhone("12345"), null);
  assert.equal(normalizeVnPhone("manor_partner"), null);
  assert.equal(normalizeVnPhone(""), null);
  assert.equal(normalizeVnPhone(undefined), null);
  assert.equal(normalizeVnPhone({ phone: "0901234567" }), null);
  for (const raw of ["0901234567", "+84 90 123 4567", "84901234567", "901234567", "845123456", "12345", "abc"]) {
    assert.equal(scriptNormalize(raw), normalizeVnPhone(raw), `script mirror differs for ${raw}`);
  }
});

test("safeEqual compares by content, any length", async () => {
  assert.equal(await safeEqual("s3cret-value", "s3cret-value"), true);
  assert.equal(await safeEqual("s3cret-value", "s3cret-valuE"), false);
  assert.equal(await safeEqual("", "x"), false);
  assert.equal(await safeEqual("short", "a-much-longer-secret"), false);
});

// ── POST /api/partner/phone-check ──────────────────────────────────────────
function fakeDb(rows) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...values) {
          calls.push({ sql, values });
          return { first: async () => rows.find((r) => r.phone === values[0]) ?? null };
        },
      };
    },
  };
}

const STAFF = [
  { phone: "0909000009", role: "partner", is_active: 1 },
  { phone: "0909000010", role: "partner", is_active: 0 },
  { phone: "0909000001", role: "receptionist", is_active: 1 },
  { phone: "0909000002", role: "manager", is_active: 1 },
];

const check = (db, over = {}) =>
  phoneCheck({ secret: "internal-secret-123", header: "internal-secret-123", enabled: () => true, body: () => ({ phone: "0909000009" }), db: () => db, ...over });

test("phone-check: secret unset → 404 and nothing read", async () => {
  const db = fakeDb(STAFF);
  let bodyRead = false;
  for (const secret of [undefined, null, "", "   "]) {
    const res = await check(db, { secret, body: () => ((bodyRead = true), { phone: "0909000009" }) });
    assert.equal(res.status, 404);
    assert.equal("partner" in res.body, false);
  }
  assert.equal(bodyRead, false);
  assert.equal(db.calls.length, 0);
});

test("phone-check: wrong or missing header → 404 (route not revealed), no D1 read", async () => {
  const db = fakeDb(STAFF);
  for (const header of [null, undefined, "", "internal-secret-12", "internal-secret-1234", "INTERNAL-SECRET-123"]) {
    const res = await check(db, { header });
    assert.equal(res.status, 404, `header ${header}`);
    assert.deepEqual(res.body, { error: "Not Found", code: "NOT_FOUND" });
  }
  assert.equal(db.calls.length, 0);
});

test("phone-check: portal off → 404", async () => {
  const res = await check(fakeDb(STAFF), { enabled: async () => false });
  assert.equal(res.status, 404);
});

test("phone-check: right secret → partner true only for an active partner row", async () => {
  const db = fakeDb(STAFF);
  const ask = async (phone) => (await check(db, { body: () => ({ phone }) })).body;
  assert.deepEqual(await ask("0909000009"), { partner: true });
  assert.deepEqual(await ask("+84 909 000 009"), { partner: true }); // normalized before lookup
  assert.deepEqual(await ask("0909000010"), { partner: false }); // inactive partner
  assert.deepEqual(await ask("0909000001"), { partner: false }); // receptionist
  assert.deepEqual(await ask("0909000002"), { partner: false }); // manager
  assert.deepEqual(await ask("0909999999"), { partner: false }); // unknown
  assert.ok(db.calls.every((c) => /FROM staff WHERE phone = \? LIMIT 1/.test(c.sql) && !/SELECT \*/.test(c.sql)));
  assert.equal(db.calls[1].values[0], "0909000009");
});

test("phone-check: invalid phone / body → 400 after the secret matched", async () => {
  for (const body of [{ phone: "123" }, { phone: "abc" }, {}, null, "0909000009"]) {
    const res = await check(fakeDb(STAFF), { body: () => body });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, "VALIDATION_FAILED");
  }
});

test("phone-check route: secret from env, header x-ei-internal, never logs the phone", () => {
  const route = src("app/api/partner/phone-check/route.ts");
  assert.match(route, /PARTNER_INTERNAL_SECRET/);
  assert.match(route, /x-ei-internal/);
  assert.doesNotMatch(route, /console\.\w+\([^\n]*\bphone\b/);
});

// ── months ────────────────────────────────────────────────────────────────
test("income months: VN month, default last 3 months, ≤ 12 months span", () => {
  // 2026-11-30T18:00Z is already 01/12/2026 in Vietnam
  assert.equal(vnMonthOf(Date.parse("2026-11-30T18:00:00Z")), "2026-12");
  assert.equal(vnMonthOf(Date.parse("2026-11-30T16:59:00Z")), "2026-11");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(addMonths("2026-11", 2), "2027-01");
  assert.equal(monthSpan("2026-01", "2026-12"), 12);
  assert.deepEqual(defaultIncomeRange(Date.parse("2026-12-07T03:00:00Z")), { from: "2026-10", to: "2026-12" });
  assert.deepEqual(defaultIncomeRange(Date.parse("2027-01-15T03:00:00Z")), { from: "2026-11", to: "2027-01" });
  assert.equal(incomeRangeError("2026-01", "2026-12"), null);
  assert.equal(incomeRangeError("2026-12", "2026-12"), null);
  assert.match(incomeRangeError("2025-12", "2026-12"), /tối đa 12 tháng/);
  assert.match(incomeRangeError("2026-12", "2026-10"), /trước hoặc bằng/);
  assert.match(incomeRangeError("2026-13", "2026-12"), /YYYY-MM/);
  assert.match(incomeRangeError("2026-1", "2026-12"), /YYYY-MM/);
  const recent = recentMonths(Date.parse("2026-12-07T03:00:00Z"), 3);
  assert.deepEqual(recent, ["2026-12", "2026-11", "2026-10"]);
});

test("income query (BFF): defaults, validation → BffInputError, never a partnerId", () => {
  const now = Date.parse("2026-12-07T03:00:00Z");
  const q = (s) => incomeQuery(new URLSearchParams(s), now);
  assert.deepEqual(q(""), { from: "2026-10", to: "2026-12" });
  assert.deepEqual(q("from=2026-05"), { from: "2026-05", to: "2026-05" });
  assert.deepEqual(q("from=2026-01&to=2026-12&partnerId=7"), { from: "2026-01", to: "2026-12" });
  assert.throws(() => q("from=2025-12&to=2026-12"), BffInputError);
  assert.throws(() => q("from=2026-12&to=2026-01"), BffInputError);
  assert.throws(() => q("from=x&to=2026-12"), BffInputError);
  const route = code("app/api/partner/commissions/route.ts");
  assert.match(route, /guarded\("partner\.portal"/);
  assert.doesNotMatch(route, /partnerId/);
});

// ── routing / UI helpers ─────────────────────────────────────────────────────
test("homePathFor(partner) is the requests page; /partner redirects there", () => {
  assert.equal(homePathFor("partner"), "/partner/requests");
  assert.equal(homePathFor("manager"), "/dashboard");
  assert.match(src("app/partner/page.tsx"), /redirect\("\/partner\/requests"\)/);
  const shell = src("components/partner/PartnerShell.tsx");
  assert.match(shell, /Yêu cầu & Đơn của tôi/);
  assert.match(shell, /"\/partner\/income"/);
  assert.match(shell, /Đặt phòng mới ↗/);
  assert.match(shell, /\/doi-tac/);
  assert.doesNotMatch(shell, /Kiểm tra phòng trống/);
});

test("/api/partner/me: partner.portal gate (fresh), returns id, name, phone", () => {
  const route = src("app/api/partner/me/route.ts");
  assert.match(route, /guarded\("partner\.portal"/);
  assert.match(route, /id: principal\.id, name: principal\.full_name, phone: principal\.phone/);
});

test("holdStateLabel: active → until HH:MM (VN), released → 'Đã thả giữ phòng', null → nothing", () => {
  const now = Date.parse("2026-12-07T03:00:00Z"); // 10:00 VN
  assert.equal(holdStateLabel(null, now), null);
  assert.equal(holdStateLabel(undefined, now), null);
  assert.deepEqual(holdStateLabel({ holdIds: ["h1"], holdUntil: "2026-12-07T05:30:00Z", active: true }, now), { active: true, text: "🔒 Đang giữ phòng tới 12:30" });
  assert.deepEqual(holdStateLabel({ holdIds: ["h1"], holdUntil: "2026-12-07T17:15:00Z", active: true }, now), { active: true, text: "🔒 Đang giữ phòng tới 00:15 08/12" });
  assert.deepEqual(holdStateLabel({ holdIds: ["h1"], holdUntil: null, active: true }, now), { active: true, text: "🔒 Đang giữ phòng" });
  assert.deepEqual(holdStateLabel({ holdIds: ["h1", "h2"], holdUntil: "2026-12-07T05:30:00Z", active: false }, now), { active: false, text: "Đã thả giữ phòng" });
});

test("service fee line only when serviceFee > 0", () => {
  assert.equal(hasServiceFee({ serviceFee: 0 }), false);
  assert.equal(hasServiceFee(null), false);
  assert.equal(hasServiceFee({ serviceFee: 27300 }), true);
  for (const p of ["components/partner/PartnerAmounts.tsx", "components/partnerRequests/PartnerRequestReviewDrawer.tsx", "components/partnerRequests/PartnerSourceCard.tsx", "components/splitStay/SplitStayPanel.tsx"]) {
    assert.match(src(p), /hasServiceFee\(/, p);
  }
});

// ── upsert-staff ─────────────────────────────────────────────────────────────
test("upsert-staff stores a partner phone normalized; staff logins unchanged", () => {
  const hash = "$2b$10$abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUV";
  assert.match(buildUpsertStaffSql({ phone: "+84 909 000 009", passwordHash: hash, fullName: "Đối tác A", role: "partner" }), /VALUES \('0909000009'/);
  assert.match(buildUpsertStaffSql({ phone: "manor_partner", passwordHash: hash, fullName: "Legacy", role: "partner" }), /VALUES \('manor_partner'/);
  assert.throws(() => buildUpsertStaffSql({ phone: "12345678", passwordHash: hash, fullName: "X", role: "partner" }), /9-11 digits/);
  assert.match(buildUpsertStaffSql({ phone: "+84909000001", passwordHash: hash, fullName: "Lễ tân", role: "receptionist" }), /VALUES \('\+84909000001'/);
});
