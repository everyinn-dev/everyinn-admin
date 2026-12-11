import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeVnPhone } from "../src/lib/partnerPhone.ts";
import { addMonths, defaultIncomeRange, incomeRangeError, monthSpan, recentMonths, vnMonthOf } from "../src/lib/partnerIncome.ts";
import { BffInputError, incomeQuery } from "../src/lib/partnerBff.ts";
import { hasServiceFee, holdStateLabel } from "../src/lib/partnerRequests.ts";
import { buildUpsertStaffSql, normalizeVnPhone as scriptNormalize } from "../scripts/upsert-staff.mjs";

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// ── phone normalization ────────────────────────────────────────────────────
test("normalizeVnPhone: any spacing / +84 / 84 / 0084 / \"+84 0…\" → 0 + 9–10 digits", () => {
  assert.equal(normalizeVnPhone("0901234567"), "0901234567");
  assert.equal(normalizeVnPhone("+84 90 123 4567"), "0901234567");
  assert.equal(normalizeVnPhone("84901234567"), "0901234567");
  assert.equal(normalizeVnPhone("090.123.4567"), "0901234567");
  assert.equal(normalizeVnPhone("901234567"), "0901234567");
  assert.equal(normalizeVnPhone("845123456"), "0845123456"); // 9 digits starting 84 = a mobile without its 0, not a country code
  assert.equal(normalizeVnPhone("02838123456"), "02838123456"); // 11-digit landline
  assert.equal(normalizeVnPhone("8402838123456"), "02838123456"); // +84 then the landline with its trunk 0
  assert.equal(normalizeVnPhone("+84 0908 736 251"), "0908736251"); // stray trunk 0 after +84 (was "00908736251")
  assert.equal(normalizeVnPhone("0084 908 736 251"), "0908736251");
  assert.equal(normalizeVnPhone("(0908) 736-251"), "0908736251");
  assert.equal(normalizeVnPhone("84123456789012"), null); // too long
  assert.equal(normalizeVnPhone("12345"), null);
  assert.equal(normalizeVnPhone("manor_partner"), null);
  assert.equal(normalizeVnPhone(""), null);
  assert.equal(normalizeVnPhone(undefined), null);
  assert.equal(normalizeVnPhone({ phone: "0901234567" }), null);
  for (const raw of ["0901234567", "+84 90 123 4567", "84901234567", "901234567", "845123456", "12345", "abc", "+84 0908 736 251", "0084908736251"]) {
    assert.equal(scriptNormalize(raw), normalizeVnPhone(raw), `script mirror differs for ${raw}`);
  }
});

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
// PTN-P: home = /partner/income, /api/partner/me shape and the phone-check removal → test/partnerSecurity.test.mjs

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
test("upsert-staff stores every phone login normalized (0…); login names unchanged", () => {
  const hash = "$2b$10$abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUV";
  assert.match(buildUpsertStaffSql({ phone: "+84 909 000 009", passwordHash: hash, fullName: "Đối tác A", role: "partner" }), /VALUES \('0909000009'/);
  assert.match(buildUpsertStaffSql({ phone: "manor_partner", passwordHash: hash, fullName: "Legacy", role: "partner" }), /VALUES \('manor_partner'/);
  assert.throws(() => buildUpsertStaffSql({ phone: "12345678", passwordHash: hash, fullName: "X", role: "partner" }), /Vietnamese number/);
  assert.match(buildUpsertStaffSql({ phone: "+84909000001", passwordHash: hash, fullName: "Lễ tân", role: "receptionist" }), /VALUES \('0909000001'/);
  assert.match(buildUpsertStaffSql({ phone: "+84 0909 000 002", passwordHash: hash, fullName: "Dọn phòng", role: "housekeeping" }), /VALUES \('0909000002'/);
});
