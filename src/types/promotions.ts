import { BookingType, LoyaltyTier, RoomClass } from "./index";

export type DiscountType = "percentage" | "fixed_amount";

export type PromotionBadgeColor = "purple" | "amber" | "emerald" | "sky" | "rose" | "indigo";

export interface PromotionCategory {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  icon: string;
  badge_color?: PromotionBadgeColor;
  color?: string;
  is_system?: number;
  sort_order: number;
  is_active: number;
  promo_count?: number;
  promotion_count?: number;
  version?: number;
  created_at: string;
  updated_at: string;
}

export interface PromotionExclusionRule {
  days: number[];
  bookingTypes: BookingType[];
}

/** PC-1: Admin-only grouping of promotions; its switch and dates bound every promotion in it. */
export interface PromotionCampaign {
  id: string;
  name: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  archivedAt: string | null;
  version: number;
  promoCount: number;
  activePromoCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Promotion {
  id: string;
  code?: string | null;
  name: string;
  category_id: string;
  category_name?: string;
  category_code?: string;
  category_icon?: string;
  category_color?: PromotionBadgeColor | string;
  description?: string | null;
  discount_type: DiscountType;
  discount_value: number;
  max_discount_amount?: number | null;
  min_order_amount: number;
  applicable_room_classes: RoomClass[];
  /** RP-3: only these room ids; empty / absent = every room of applicable_room_classes */
  applicable_room_ids?: string[];
  applicable_booking_types: BookingType[];
  applicable_loyalty_tiers: LoyaltyTier[];
  applicable_days_of_week?: number[];
  start_date: string | null;
  end_date: string | null;
  booking_window_start?: string | null;
  booking_window_end?: string | null;
  min_nights?: number;
  blackout_dates?: string[];
  is_stackable_with_holiday?: number;
  /** AI-8: "Công khai cho Home" — the AI receptionist advertises it and Core applies it without a code. */
  is_public?: number;
  /** PC-1: Admin campaign (never shown to guests); campaign_active false = the campaign is off / archived */
  campaign_id?: string | null;
  campaign_name?: string | null;
  campaign_active?: boolean;
  /** PC-1: added to other eligible stackable promotions of a stay (default off) */
  is_stackable?: number;
  stack_priority?: number;
  /** PC-1: on these weekdays (0 = CN) not for these booking types (empty = every type) */
  exclusion_rules?: PromotionExclusionRule[];
  usage_limit: number | null;
  max_uses_per_guest?: number | null;
  used_count: number;
  is_active: number;
  version?: number;
  created_by_staff_id?: number | null;
  created_by_staff_name?: string;
  created_at: string;
  updated_at: string;
}

export interface PromotionEvaluationContext {
  roomClass: RoomClass;
  /** RP-3: the selected room, checked against applicable_room_ids */
  roomId?: string;
  /** RP-3: room id → room number, only for the "Chỉ áp dụng cho phòng …" reason */
  roomLabels?: Record<string, string>;
  bookingType: BookingType;
  checkinAt: Date;
  checkoutAt?: Date;
  basePrice: number; // Giá cơ bản của hình thức đặt phòng (Promotion chỉ giảm trên basePrice)
  rawSubtotal?: number; // Tương thích ngược nếu caller cũ truyền rawSubtotal
  memberTier: LoyaltyTier;
  hasHolidaySurcharge?: boolean;
  guestUsedCount?: number;
}

export type PromotionEligibilityContext = PromotionEvaluationContext;

export interface PromotionEvaluationResult {
  eligible: boolean;
  reason?: string;
  discountAmount: number;
  finalPrice: number;
  promotion?: Promotion;
  /** RP-6: multi-night day stay only partly covered (Core discounts only those nights; this is an estimate) */
  coveredNights?: number;
  totalNights?: number;
}

export type PromotionValidationResult = PromotionEvaluationResult;
