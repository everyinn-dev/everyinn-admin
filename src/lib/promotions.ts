import type {
  Promotion,
  PromotionEvaluationContext,
  PromotionEvaluationResult,
} from "@/types/promotions";
import { getLogicalStayDate } from "./pricing.ts";

const DAY_LABEL: Record<number, string> = { 0: "CN", 1: "T2", 2: "T3", 3: "T4", 4: "T5", 5: "T6", 6: "T7" };
const TYPE_LABEL: Record<string, string> = { hourly: "Combo giờ", overnight: "Qua đêm", dayuse: "Theo ngày", custom: "Tuỳ chỉnh" };
/** 0 = Sunday … 6 = Saturday of a YYYY-MM-DD date (timezone-free). */
const weekdayOf = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();

function formatYmdLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Pure function to evaluate if a promotion is eligible for a given booking context
 * and compute the exact discount amount in VND (strictly on basePrice!).
 */
export function evaluatePromotion(
  promo: Promotion,
  ctx: PromotionEvaluationContext
): PromotionEvaluationResult {
  const basePrice = ctx.basePrice ?? ctx.rawSubtotal ?? 0;

  // 1. Check active status
  if (!promo.is_active) {
    return {
      eligible: false,
      reason: "Chương trình ưu đãi đang tạm dừng.",
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 2. Check usage limit
  if (promo.usage_limit !== null && promo.used_count >= promo.usage_limit) {
    return {
      eligible: false,
      reason: `Đã hết lượt sử dụng (${promo.used_count}/${promo.usage_limit}).`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  if (
    promo.max_uses_per_guest !== null &&
    promo.max_uses_per_guest !== undefined &&
    ctx.guestUsedCount !== undefined &&
    ctx.guestUsedCount >= promo.max_uses_per_guest
  ) {
    return {
      eligible: false,
      reason: `Khách đã dùng tối đa ${promo.max_uses_per_guest} lần mã này.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 3. Check minimum order amount (against basePrice)
  if (promo.min_order_amount > 0 && basePrice < promo.min_order_amount) {
    return {
      eligible: false,
      reason: `Đơn tối thiểu ${promo.min_order_amount.toLocaleString("vi-VN")}đ.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 4. Check room class
  if (
    promo.applicable_room_classes.length > 0 &&
    !promo.applicable_room_classes.includes(ctx.roomClass)
  ) {
    return {
      eligible: false,
      reason: `Chỉ áp dụng cho hạng phòng ${promo.applicable_room_classes.join(", ").toUpperCase()}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 4b. RP-3: room limit (only when the caller knows the room; Core re-checks with PROMOTION_ROOM)
  const roomIds = promo.applicable_room_ids ?? [];
  if (roomIds.length > 0 && ctx.roomId !== undefined && !roomIds.includes(ctx.roomId)) {
    return {
      eligible: false,
      reason: `Chỉ áp dụng cho phòng ${roomIds.map((id) => ctx.roomLabels?.[id] ?? id).join(", ")}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 5. Check booking type
  if (promo.applicable_booking_types.length > 0) {
    const isMatchingType = promo.applicable_booking_types.some((t) => {
      if (t === ctx.bookingType) return true;
      if (ctx.bookingType === "hourly" && ((t as string) === "combo3h" || (t as string) === "combo6h")) return true;
      if (ctx.bookingType === "dayuse" && (t as string) === "dayroom") return true;
      return false;
    });
    if (!isMatchingType) {
      const typeMap: Record<string, string> = {
        hourly: "Theo giờ",
        overnight: "Qua đêm",
        dayuse: "Theo ngày",
        custom: "Tuỳ chỉnh",
        combo3h: "Theo giờ (3h)",
        combo6h: "Theo giờ (6h)",
        dayroom: "Theo ngày",
      };
      const allowedLabels = promo.applicable_booking_types.map((t) => typeMap[t] || t).join(", ");
      return {
        eligible: false,
        reason: `Chỉ áp dụng cho hình thức: ${allowedLabels}.`,
        discountAmount: 0,
        finalPrice: basePrice,
      };
    }
  }

  // 6. Check loyalty tier
  if (
    promo.applicable_loyalty_tiers.length > 0 &&
    !promo.applicable_loyalty_tiers.includes(ctx.memberTier)
  ) {
    return {
      eligible: false,
      reason: `Yêu cầu hạng thành viên: ${promo.applicable_loyalty_tiers.join(", ").toUpperCase()}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 7. Check date range (start_date .. end_date) using logical stay date
  const checkinDateStr = getLogicalStayDate(ctx.checkinAt, ctx.bookingType);
  // RP-6: a multi-night day stay is judged night by night (Core 'promo_nightly'): one covered night is enough, and the
  // discount covers only those nights. Date range / blackout / weekday / holiday checks then apply per night.
  const stayNights = nightsOfStay(checkinDateStr, ctx);
  const coveredNights = stayNights.length > 1 ? stayNights.filter((d) => nightCovered(promo, d, ctx.bookingType)) : [];
  const covered = coveredNights.length > 0;
  if (!covered && promo.start_date && checkinDateStr < promo.start_date) {
    return {
      eligible: false,
      reason: `Áp dụng từ ngày ${promo.start_date}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }
  if (!covered && promo.end_date && checkinDateStr > promo.end_date) {
    return {
      eligible: false,
      reason: `Đã hết hạn từ ngày ${promo.end_date}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 7b. Check booking window
  const todayYmd = formatYmdLocal(new Date());
  if (promo.booking_window_start && todayYmd < promo.booking_window_start) {
    return {
      eligible: false,
      reason: `Mở đặt từ ngày ${promo.booking_window_start}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }
  if (promo.booking_window_end && todayYmd > promo.booking_window_end) {
    return {
      eligible: false,
      reason: `Đã đóng cửa sổ đặt ngày ${promo.booking_window_end}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 7c. Check min nights
  if (promo.min_nights && promo.min_nights > 1 && ctx.checkoutAt) {
    const nights =
      ctx.bookingType === "dayuse"
        ? Math.max(1, Math.round((ctx.checkoutAt.getTime() - ctx.checkinAt.getTime()) / (21 * 3600_000)))
        : 1;
    if (nights < promo.min_nights) {
      return {
        eligible: false,
        reason: `Yêu cầu đặt tối thiểu ${promo.min_nights} đêm.`,
        discountAmount: 0,
        finalPrice: basePrice,
      };
    }
  }

  // 7d. Check blackout dates
  if (!covered && promo.blackout_dates && promo.blackout_dates.includes(checkinDateStr)) {
    return {
      eligible: false,
      reason: `Không áp dụng vào ngày lễ/cao điểm (${checkinDateStr}).`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 7e. Check holiday stackability
  if (!covered && promo.is_stackable_with_holiday === 0 && ctx.hasHolidaySurcharge) {
    return {
      eligible: false,
      reason: "Không áp dụng đồng thời với phụ thu Lễ/Tết.",
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 8. Check day of week (0 = Sunday .. 6 = Saturday) — NW-1: the NIGHT's weekday (an overnight check-in at
  // 00:00–05:59 Saturday is Friday night), exactly like Booking Core
  const dayOfWeek = weekdayOf(checkinDateStr);
  const excluded = promo.exclusion_rules?.find((r) => r.days.includes(dayOfWeek) && r.bookingTypes.includes(ctx.bookingType));
  if (!covered && excluded) {
    return {
      eligible: false,
      reason: `Không áp dụng ${TYPE_LABEL[ctx.bookingType] ?? ctx.bookingType} vào ${DAY_LABEL[dayOfWeek]}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }
  const applicableDays = promo.applicable_days_of_week || [];
  if (
    !covered &&
    applicableDays.length > 0 &&
    !applicableDays.includes(dayOfWeek)
  ) {
    const allowedDays = applicableDays.map((d) => DAY_LABEL[d]).join(", ");
    return {
      eligible: false,
      reason: `Chỉ áp dụng các ngày: ${allowedDays}.`,
      discountAmount: 0,
      finalPrice: basePrice,
    };
  }

  // 9. Calculate discount amount strictly on basePrice (RP-6: only the covered nights' share of it)
  const partial = covered && coveredNights.length < stayNights.length;
  const discountBase = partial ? Math.round((basePrice * coveredNights.length) / stayNights.length) : basePrice;
  let discountAmount = 0;
  if (promo.discount_type === "percentage") {
    discountAmount = Math.round((discountBase * promo.discount_value) / 100);
    if (promo.max_discount_amount && promo.max_discount_amount > 0) {
      discountAmount = Math.min(discountAmount, promo.max_discount_amount);
    }
  } else {
    discountAmount = Math.round(promo.discount_value);
  }

  discountAmount = Math.min(discountAmount, discountBase);

  return {
    eligible: true,
    discountAmount,
    finalPrice: Math.max(0, basePrice - discountAmount),
    ...(partial ? { coveredNights: coveredNights.length, totalNights: stayNights.length } : {}),
  };
}

/** RP-6: the business dates of a day stay's nights (other stays: one date). */
function nightsOfStay(first: string, ctx: PromotionEvaluationContext): string[] {
  if (ctx.bookingType !== "dayuse" || !ctx.checkoutAt) return [first];
  const n = Math.max(1, Math.round((ctx.checkoutAt.getTime() - ctx.checkinAt.getTime()) / (21 * 3600_000)));
  const start = Date.parse(`${first}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

/** RP-6: one night inside the dates, on an allowed weekday and not a blackout date. */
function nightCovered(promo: Promotion, date: string, bookingType: PromotionEvaluationContext["bookingType"]): boolean {
  if (promo.start_date && date < promo.start_date) return false;
  if (promo.end_date && date > promo.end_date) return false;
  if (promo.blackout_dates?.includes(date)) return false;
  const dow = weekdayOf(date);
  if (promo.exclusion_rules?.some((r) => r.days.includes(dow) && r.bookingTypes.includes(bookingType))) return false;
  const days = promo.applicable_days_of_week || [];
  return days.length === 0 || days.includes(dow);
}
