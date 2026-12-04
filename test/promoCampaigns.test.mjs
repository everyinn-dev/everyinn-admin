/**
 * PC-1 (owner 2026-12-01): promotion form fixes, campaigns, exclusions, stacking, sandbox.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { promotionStatus, todayVn } from "../src/lib/promotionStatus.ts";
import { cellsOf, dateRange, exclusionSummary, groupRuns, rulesOf } from "../src/lib/promotionExclusions.ts";
import { promotionExtrasFromBody, toLegacyPromotion } from "../src/lib/coreMappers.ts";
import { daysLabel, promotionSummary, promotionWarnings } from "../src/lib/promotionSummary.ts";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("#1 new promotion: no silent 100.000đ cap; #4 Premier preselected; #5 holiday: applies unless excluded (HS-1)", () => {
  const modal = src("src/components/promotions/PromotionModal.tsx");
  assert.doesNotMatch(modal, /setMaxDiscountAmount\(100000\)/);
  assert.match(modal, /setMaxDiscountAmount\(""\)/);
  assert.match(modal, /const ALL_CLASSES: RoomClass\[\] = \["haven", "signature", "premier"\]/);
  assert.match(modal, /useState<RoomClass\[\]>\(ALL_CLASSES\)/);
  assert.match(modal, /isStackableWithHoliday, setIsStackableWithHoliday\] = useState\(true\)/); // HS-1 default
  assert.match(modal, /setIsStackableWithHoliday\(true\); \/\/ HS-1/);
});

test("#7 dates always visible, seasonal needs an end date; #9 real room sizes", () => {
  const modal = src("src/components/promotions/PromotionModal.tsx");
  assert.doesNotMatch(modal, /hasDateLimit/);
  assert.match(modal, /categoryId === SEASONAL_CATEGORY && !endDate\)/); // PC-2: groups have no dates
  assert.match(modal, /Haven \(16m²\)/);
  assert.match(modal, /Signature \(24m²\)/);
  assert.doesNotMatch(modal, /22m²|28m²/);
});

test("#8 status counts a promotion as running only when on, campaign on and today inside its dates (VN)", () => {
  const today = "2026-12-01";
  const p = { is_active: 1, start_date: null, end_date: null, campaign_active: true };
  assert.equal(promotionStatus(p, today), "live");
  assert.equal(promotionStatus({ ...p, end_date: "2026-11-30" }, today), "expired");
  assert.equal(promotionStatus({ ...p, start_date: "2026-12-02" }, today), "upcoming");
  assert.equal(promotionStatus({ ...p, is_active: 0 }, today), "paused");
  assert.equal(promotionStatus({ ...p, campaign_active: false }, today), "campaign_paused");
  assert.equal(promotionStatus(p, today, { startDate: null, endDate: "2026-11-30" }), "expired"); // campaign narrows
  assert.equal(todayVn(Date.parse("2026-11-30T17:30:00Z")), "2026-12-01"); // 00:30 VN
  const page = src("src/app/promotions/page.tsx");
  assert.match(page, /isPromotionLive\(p, today,/);
});

test("exclusions: calendar ranges and the weekday × booking-type matrix", () => {
  assert.deepEqual(dateRange("2026-12-30", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.deepEqual(dateRange("2026-12-24", ""), ["2026-12-24"]);
  assert.deepEqual(groupRuns(["2026-12-26", "2026-12-24", "2026-12-25", "2027-01-01"]), [
    { from: "2026-12-24", to: "2026-12-26" },
    { from: "2027-01-01", to: "2027-01-01" },
  ]);
  const rules = rulesOf(new Set(["0:hourly", "5:dayuse"]));
  assert.deepEqual(rules, [{ days: [5], bookingTypes: ["dayuse"] }, { days: [0], bookingTypes: ["hourly"] }]);
  assert.deepEqual([...cellsOf(rules)].sort(), ["0:hourly", "5:dayuse"]);
  assert.equal(exclusionSummary(rules), "T6: Theo ngày · CN: Combo giờ");
  assert.doesNotMatch(src("src/components/promotions/PromotionModal.tsx"), /Blackout YYYY-MM-DD/);
});

test("campaign / stacking / exclusions go to Core and come back", () => {
  assert.deepEqual(promotionExtrasFromBody({ campaign_id: "CAMP-1", is_stackable: 1, stack_priority: "20", exclusion_rules: [{ days: [0], bookingTypes: ["hourly"] }, { days: [] }] }), {
    campaignId: "CAMP-1",
    isStackable: true,
    stackPriority: 20,
    exclusionRules: [{ days: [0], bookingTypes: ["hourly"] }],
  });
  assert.deepEqual(promotionExtrasFromBody({ campaign_id: "" }), { campaignId: null });
  assert.deepEqual(promotionExtrasFromBody({ name: "x" }), {});
  const legacy = toLegacyPromotion({
    id: "P", categoryId: "cat_seasonal", categoryName: null, categoryCode: null, categoryIcon: null, categoryColor: null, name: "P", code: null, description: null,
    discountType: "percentage", discountValue: 15, maxDiscountAmount: null, minOrderAmount: 0, applicableRoomClasses: ["haven"], applicableBookingTypes: ["hourly"],
    startDate: null, endDate: null, usageLimit: null, usedCount: 0, isActive: true, version: 1, createdAt: "", updatedAt: "",
    campaignId: "CAMP-1", campaignName: "Cuối năm", campaignActive: false, isStackable: true, stackPriority: 20, exclusionRules: [{ days: [0], bookingTypes: ["hourly"] }],
  });
  assert.equal(legacy.campaign_id, "CAMP-1");
  assert.equal(legacy.campaign_active, false);
  assert.equal(legacy.is_stackable, 1);
  assert.equal(legacy.stack_priority, 20);
  assert.deepEqual(legacy.exclusion_rules, [{ days: [0], bookingTypes: ["hourly"] }]);
  for (const route of ["src/app/api/promotions/route.ts", "src/app/api/promotions/[id]/route.ts"]) assert.match(src(route), /Object\.assign\(coreBody, promotionExtrasFromBody\(body\)\)/);
});

test("list page: sandbox, stack order and campaign grouping are wired to Core routes", () => {
  const page = src("src/app/promotions/page.tsx");
  for (const c of ["<PromoSandbox />", "<StackOrderPanel", "<CampaignModal", 'fetch("/api/promotions/campaigns")']) assert.ok(page.includes(c), c);
  assert.match(src("src/app/api/promotions/preview/route.ts"), /"\/internal\/v1\/promotions\/preview"/);
  assert.match(src("src/app/api/promotions/stack-order/route.ts"), /bookingCore\.put/);
  assert.match(src("src/app/api/promotions/campaigns/route.ts"), /"\/internal\/v1\/promotion-campaigns"/);
  assert.match(src("src/components/promotions/PromotionsList.tsx"), /Ưu đãi không thuộc chiến dịch/);
});

// ── PC-2 ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const noel = {
  name: "Ưu đãi cuối năm",
  discountType: "percentage",
  discountValue: 15,
  maxDiscountAmount: null,
  roomClasses: ["haven", "signature", "premier"],
  roomIds: [],
  bookingTypes: ["hourly", "overnight", "dayuse", "custom"],
  daysOfWeek: [0, 1, 2, 3, 4, 5],
  startDate: null,
  endDate: "2026-12-14",
  blackoutDates: [],
  exclusionRules: [{ days: [0], bookingTypes: ["hourly"] }, { days: [5], bookingTypes: ["dayuse"] }],
  minNights: 1,
  isStackableWithHoliday: false,
  isStackable: false,
  isPublic: true,
  isActive: true,
};

test("PC-2 summary reads the owner's example back in one sentence", () => {
  assert.equal(daysLabel([0, 1, 2, 3, 4, 5]), "CN–T6");
  assert.equal(daysLabel([1, 2, 3, 4]), "T2–T5");
  assert.equal(daysLabel([1, 3]), "T2, T4");
  assert.equal(
    promotionSummary(noel),
    "Giảm 15% mọi hạng phòng, mọi hình thức, CN–T6, đến hết 14/12/2026; không giảm CN: Combo giờ · T6: Theo ngày; không áp dụng ngày Lễ; không cộng dồn; tự áp cho khách (web, AI).",
  );
});

test("PC-2 warnings: past end date and full exclusion block saving; overlapping public promotions are explained", () => {
  assert.deepEqual(promotionWarnings(noel, "2026-12-01"), []);
  assert.equal(promotionWarnings({ ...noel, endDate: "2026-11-30" }, "2026-12-01")[0].level, "error");
  const allOut = promotionWarnings({ ...noel, bookingTypes: ["hourly"], daysOfWeek: [0], exclusionRules: [{ days: [0], bookingTypes: ["hourly"] }] }, "2026-12-01");
  assert.ok(allOut.some((w) => w.level === "error" && /không bao giờ áp dụng/.test(w.message)));
  const other = { id: "X", name: "15% Signature", roomClasses: ["signature"], bookingTypes: ["overnight"], daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startDate: null, endDate: "2026-12-31", isStackable: false, isPublic: true, isActive: true };
  const clash = promotionWarnings(noel, "2026-12-01", [other]);
  assert.equal(clash[0].level, "info");
  assert.match(clash[0].message, /"15% Signature".*mức giảm cao hơn/);
  assert.deepEqual(promotionWarnings(noel, "2026-12-01", [other], "X"), []); // itself
  assert.deepEqual(promotionWarnings({ ...noel, isStackable: true }, "2026-12-01", [{ ...other, isStackable: true }]), []); // both stack
});

test("PC-2 groups have no dates; every switch / extend / archive / edit goes through the impact dialog", () => {
  const camp = src("src/components/promotions/CampaignModal.tsx");
  assert.doesNotMatch(camp, /type="date"|startDate/); // PC-3: display.endDate is read-only ("đến hết …" from the promotions)
  const list = src("src/components/promotions/PromotionsList.tsx");
  for (const k of ["handleToggleActive = (p: Promotion) =>\n    setImpactReq", "const handleDelete = (p: Promotion) =>\n    setImpactReq", "const toggleCampaign = (c: PromotionCampaign) =>\n    setImpactReq", "const archiveCampaign = (c: PromotionCampaign) =>\n    setImpactReq", "const askExtend"]) {
    assert.ok(list.includes(k.replace(/\\n/g, "\n")), k);
  }
  assert.match(list, /⧉ Nhân bản/);
  assert.match(list, /⏩ Gia hạn/);
  const modal = src("src/components/promotions/PromotionModal.tsx");
  assert.match(modal, /if \(promotion\) \{\n      \/\/ PC-2: editing a live promotion → show what the change touches first/);
  assert.match(modal, /setName\(promotion \? src\.name \|\| "" : `\$\{src\.name\} \(bản sao\)`\)/);
  assert.match(src("src/app/api/promotions/[id]/impact/route.ts"), /\/impact`/);
});

// ── PC-3 ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test("PC-3 campaign = the guest promotion card: title, content lines, public switch; terms + warnings come from Core", async () => {
  const camp = src("src/components/promotions/CampaignModal.tsx");
  for (const k of ["contentLines: cleanLines", "isPublic,", "Hiện trên landing", "Dùng nội dung gợi ý", "Điều khoản chi tiết (tự động)", "display.promotions.map", "campaign!.warnings!.map", "MAX_LINES = 6", "MAX_LEN = 120"]) assert.ok(camp.includes(k), k);
  const { campaignDisplayFields } = await import("../src/lib/campaignFields.ts");
  assert.deepEqual(campaignDisplayFields({ contentLines: ["a", 2], isPublic: 1, sortOrder: "5", name: "x" }), { contentLines: ["a", "2"], isPublic: true, sortOrder: 5 });
  assert.deepEqual(campaignDisplayFields({ name: "x" }), {});
  for (const route of ["src/app/api/promotions/campaigns/route.ts", "src/app/api/promotions/campaigns/[id]/route.ts"]) assert.match(src(route), /campaignDisplayFields\(body\)/);
  assert.match(src("src/app/api/promotions/campaigns/route.ts"), /unlistedPublicPromotions/);
  const list = src("src/components/promotions/PromotionsList.tsx");
  for (const k of ["🌐 Hiện trên landing", "cảnh báo nội dung", "chưa có trên thẻ ưu đãi của landing"]) assert.ok(list.includes(k), k);
});

test("HS-1: surcharge BFF speaks Core field names; classes/rooms of any branch; promo excludes holidays only when asked", async () => {
  const { readFileSync } = await import("node:fs");
  const { coreSurchargeBody } = await import("../src/lib/surchargeFields.ts");
  const full = coreSurchargeBody({ name: " Tết ", surcharge_type: "holiday", calc_mode: "percentage", amount: "0", unit_scope: "per_booking", applicable_room_classes: [], applicable_room_ids: ["premier-pre01"], code: "X" }, false);
  assert.equal(full.ruleType, "holiday");
  assert.equal(full.calcMethod, "percentage");
  assert.equal(full.chargeUnit, "per_stay");
  assert.equal(full.amount, 0);
  assert.equal(full.name, "Tết");
  assert.deepEqual(full.applicableRoomIds, ["premier-pre01"]);
  assert.equal("code" in full, false);
  assert.equal("propertyId" in full, false);
  const patch = coreSurchargeBody({ amount: 20, expectedVersion: 3 }, true);
  assert.deepEqual(patch, { amount: 20, expectedVersion: 3 });

  const modal = readFileSync(new URL("../src/components/promotions/SurchargeModal.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(modal, /Chi nhánh:|BRANCH_OPTIONS|property_id: branch/);
  assert.match(modal, /applicable_room_ids/);
  const promo = readFileSync(new URL("../src/components/promotions/PromotionModal.tsx", import.meta.url), "utf8");
  assert.match(promo, /Không áp dụng vào ngày Lễ/);
});
