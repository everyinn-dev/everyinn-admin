/**
 * PC-2: plain-language summary of a promotion and the warnings shown in the form before saving.
 * Pure (no React) so node tests import it. Dates are VN business dates (YYYY-MM-DD).
 */
import type { BookingType, RoomClass } from "@/types";
import type { PromotionExclusionRule } from "@/types/promotions";
import { exclusionSummary } from "./promotionExclusions.ts";

export interface PromotionDraft {
  name?: string;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  maxDiscountAmount?: number | null;
  roomClasses: RoomClass[];
  roomIds?: string[];
  bookingTypes: BookingType[];
  daysOfWeek: number[];
  startDate: string | null;
  endDate: string | null;
  blackoutDates: string[];
  exclusionRules: PromotionExclusionRule[];
  minNights: number;
  isStackableWithHoliday: boolean;
  isStackable: boolean;
  isPublic: boolean;
  isActive: boolean;
}

/** An existing promotion, as the overlap check needs it. */
export interface PromotionLite {
  id: string;
  name: string;
  roomClasses: RoomClass[];
  bookingTypes: BookingType[];
  daysOfWeek: number[];
  startDate: string | null;
  endDate: string | null;
  isStackable: boolean;
  isPublic: boolean;
  isActive: boolean;
}

const DAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const CLASS: Record<string, string> = { haven: "Haven", signature: "Signature", premier: "Premier" };
const TYPE: Record<string, string> = { hourly: "Combo giờ", overnight: "Qua đêm", dayuse: "Theo ngày", custom: "Tuỳ chỉnh" };
const ALL_TYPES: BookingType[] = ["hourly", "overnight", "dayuse", "custom"];
const ALL_CLASSES: RoomClass[] = ["haven", "signature", "premier"];
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;

/** "CN–T6", "T2–T5", "T2, T4" (Monday-first order). */
export function daysLabel(days: number[]): string {
  const set = new Set(days);
  if (set.size === 7 || set.size === 0) return "cả tuần";
  const order = [1, 2, 3, 4, 5, 6, 0];
  const picked = order.filter((d) => set.has(d));
  // a contiguous run in the circular week (e.g. CN–T6 = 0,1,2,3,4,5)
  for (let start = 0; start < 7; start++) {
    const run = Array.from({ length: picked.length }, (_, i) => order[(start + i) % 7]!);
    if (run.every((d) => set.has(d)) && picked.length > 1) return `${DAY[run[0]!]}–${DAY[run[run.length - 1]!]}`;
  }
  return picked.map((d) => DAY[d]).join(", ");
}

/** One sentence a manager can read back: what, for whom, when, and what is excluded. */
export function promotionSummary(p: PromotionDraft): string {
  const amount = p.discountType === "percentage" ? `Giảm ${p.discountValue}%${p.maxDiscountAmount ? ` (tối đa ${vnd(p.maxDiscountAmount)})` : ""}` : `Giảm ${vnd(p.discountValue)}`;
  const classes = p.roomClasses.length === 0 || ALL_CLASSES.every((c) => p.roomClasses.includes(c)) ? "mọi hạng phòng" : p.roomClasses.map((c) => CLASS[c] ?? c).join(", ");
  const rooms = p.roomIds && p.roomIds.length > 0 ? ` (chỉ ${p.roomIds.length} phòng đã chọn)` : "";
  const types = ALL_TYPES.every((t) => p.bookingTypes.includes(t)) ? "mọi hình thức" : p.bookingTypes.map((t) => TYPE[t] ?? t).join(", ");
  const when = p.startDate && p.endDate ? `từ ${dmy(p.startDate)} đến hết ${dmy(p.endDate)}` : p.endDate ? `đến hết ${dmy(p.endDate)}` : p.startDate ? `từ ${dmy(p.startDate)}` : "không giới hạn ngày";
  const parts = [`${amount} ${classes}${rooms}, ${types}, ${daysLabel(p.daysOfWeek)}, ${when}`];
  const ex = exclusionSummary(p.exclusionRules);
  if (ex) parts.push(`không giảm ${ex}`);
  if (p.blackoutDates.length) parts.push(`trừ ${p.blackoutDates.length} ngày cao điểm`);
  if (!p.isStackableWithHoliday) parts.push("không áp dụng ngày Lễ");
  if (p.minNights > 1) parts.push(`từ ${p.minNights} đêm`);
  parts.push(p.isStackable ? "cộng dồn với ưu đãi cộng dồn khác" : "không cộng dồn");
  parts.push(p.isPublic ? "tự áp cho khách (web, AI)" : "chỉ áp khi nhập mã / nhân viên chọn");
  return `${parts.join("; ")}.`;
}

export interface PromotionWarning {
  level: "error" | "warn" | "info";
  message: string;
}

const overlapDates = (a: { startDate: string | null; endDate: string | null }, b: { startDate: string | null; endDate: string | null }) =>
  (!a.startDate || !b.endDate || a.startDate <= b.endDate) && (!b.startDate || !a.endDate || b.startDate <= a.endDate);

/**
 * Problems a manager should see before saving: a promotion that can never apply, one that is already over, and
 * public promotions it competes with (the guest only gets the larger one unless both stack).
 */
export function promotionWarnings(p: PromotionDraft, today: string, others: PromotionLite[] = [], selfId?: string | null): PromotionWarning[] {
  const out: PromotionWarning[] = [];
  if (p.endDate && p.endDate < today) out.push({ level: "error", message: `Ngày kết thúc ${dmy(p.endDate)} đã qua — ưu đãi sẽ không áp dụng cho ai.` });
  if (p.startDate && p.endDate && p.startDate > p.endDate) out.push({ level: "error", message: "Ngày bắt đầu sau ngày kết thúc." });
  // every (day × type) the promotion covers is excluded → it never applies
  const cells = p.daysOfWeek.flatMap((d) => p.bookingTypes.map((t) => [d, t] as const));
  const excluded = (d: number, t: BookingType) => p.exclusionRules.some((r) => r.days.includes(d) && (r.bookingTypes.length === 0 || r.bookingTypes.includes(t)));
  if (cells.length > 0 && cells.every(([d, t]) => excluded(d, t))) out.push({ level: "error", message: "Phần loại trừ đã phủ hết các thứ và hình thức đã chọn — ưu đãi sẽ không bao giờ áp dụng." });
  if (p.discountType === "percentage" && p.discountValue >= 50) out.push({ level: "warn", message: `Mức giảm ${p.discountValue}% khá cao — kiểm tra lại trước khi lưu.` });
  if (p.isPublic && p.isActive) {
    const clash = others.filter(
      (o) =>
        o.id !== selfId &&
        o.isPublic &&
        o.isActive &&
        !(o.isStackable && p.isStackable) &&
        o.roomClasses.some((c) => p.roomClasses.length === 0 || p.roomClasses.includes(c)) &&
        o.bookingTypes.some((t) => p.bookingTypes.includes(t)) &&
        o.daysOfWeek.some((d) => p.daysOfWeek.includes(d)) &&
        overlapDates(o, p) &&
        (!o.endDate || o.endDate >= today),
    );
    if (clash.length) {
      out.push({
        level: "info",
        message: `Trùng thời gian với ưu đãi công khai: ${clash.map((c) => `"${c.name}"`).join(", ")}. Khách chỉ được mức giảm cao hơn${p.isStackable ? "" : " (bật \"Cho phép cộng dồn\" ở cả hai nếu muốn cộng)"}.`,
      });
    }
  }
  return out;
}
