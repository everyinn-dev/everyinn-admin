/**
 * booking-kit / types — SOURCE OF TRUTH: everyinn-platform-docs/shared/booking-kit/ (synced; edit here only).
 * Narrow views of the Booking Core storefront / availability and the agent-core booking-session DTOs
 * (contracts: booking-core.openapi.json, agent-landing.openapi.json, agent-core.openapi.json).
 */
import type { OvernightShift } from "./stay";

/** MP-2: premier = Every Inn Cầm Bá Thước (prop-02). Display names / colours live in each app's class registry. */
export type RoomClass = "haven" | "signature" | "premier";
type ClassRates = { combo3h: number | null; overnight: number | null; dayroom: number | null; extraHourFee: number };

/** MP-2: one branch of the chain (Booking Core properties). */
export interface PropertyInfo {
  id: string;
  name: string;
  address: string;
  hotline?: string | null;
}

export interface Storefront {
  catalogVersion: number;
  bank: { bankId: string | null; account: string | null; holderName: string | null } | null;
  /** MP-2: every active branch (absent on an older Core) */
  properties?: PropertyInfo[];
  rooms: { id: string; propertyId?: string; roomNumber: string; name: string; roomClass: RoomClass; floor: number; areaSqm: number | null; maxGuests: number }[];
  /** haven / signature always; premier only while a branch sells it */
  rates: Record<"haven" | "signature", ClassRates> & { premier?: ClassRates };
  extraGuest: { standardGuests: number; feePerGuest: number; roomClasses: string[] };
  hourly: { minHours: number; firstCheckin: string; lastCheckin: string; slots: number[] };
  overnight: { window_start: string; window_end: string; max_addon_hours: number; shifts: OvernightShift[] };
  dayuse: { checkin: string; checkout: string };
  bookingWindow: { today: string; maxAdvanceDays: number; maxDate: string; minLeadMinutes: number };
  /** RP-2: each selling room's own list price (room price while room pricing is on, else its class price); absent on an older Core */
  roomRates?: Record<string, ClassRates>;
  /** RP-2: true = Core prices every room by its own list price */
  roomPricing?: { enabled: boolean };
  /** RP-6: true = Core discounts only the nights a promotion covers (multi-night day stays); absent = first night decides */
  promoNightly?: { enabled: boolean };
  publicPromotions: PublicPromotion[];
}

/** Public promotion as the storefront shows it (no code). Core applies it at quote time; these fields only describe it. */
export interface PublicPromotion {
  id: string;
  name: string;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  description: string | null;
  maxDiscountAmount?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  applicableRoomClasses?: RoomClass[];
  /** RP-2: only these rooms; empty / absent = every room of applicableRoomClasses */
  applicableRoomIds?: string[];
  applicableBookingTypes?: string[];
  /** 0 = Sunday … 6 = Saturday (VN business day) */
  applicableDaysOfWeek?: number[];
  /** RP-6 (terms shown to guests; absent on an older Core) */
  minNights?: number;
  blackoutDates?: string[];
  minOrderAmount?: number;
  isStackableWithHoliday?: boolean;
  bookingWindowStart?: string | null;
  bookingWindowEnd?: string | null;
  /** PC-1: on these weekdays (0=CN…6=T7) not for these booking types (empty = every type) */
  exclusionRules?: { days: number[]; bookingTypes: string[] }[];
}

export interface AddonOption {
  hours: number;
  type: "early_checkin" | "late_checkout";
  shortLabel: string;
  label: string;
  effectiveTimeIso: string;
  surchargeVnd: number;
  available: boolean;
  unavailableReason?: string;
}

export interface SearchRoom {
  room: { id: string; propertyId?: string; roomNumber: string; name: string; roomClass: RoomClass; maxGuests: number; areaSqm: number | null; floor: number };
  available: boolean;
  reasons: { code: string; message: string }[];
  price: { basePrice: number; subtotal: number; extraGuestFee: number; extraFee: number; holidaySurcharge: number; total?: number; promotion?: { name: string; discount: number; appliedNights?: number | null; totalNights?: number | null } | null; lines: { code: string; label: string; amount: number }[] } | null;
  overnightAddons?: { shift: string; maxEarlyAllowedByRule: number; maxLateAllowedByRule: number; surchargePerHour: number; earlyCheckinOptions: AddonOption[]; lateCheckoutOptions: AddonOption[] } | null;
}

export interface SearchResult {
  bookingsVersion: number;
  checkinAt: string;
  checkoutAt: string;
  bookingWindow: { maxAdvanceDays: number; maxDate: string };
  warnings?: { code: string; message: string }[];
  shiftSummary?: { code: string; label: string; checkinAt: string; checkoutAt: string; availableRooms: number; past: boolean }[];
  rooms: SearchRoom[];
}

export type SessionStatus = "holding" | "awaiting_payment" | "payment_claimed" | "underpaid" | "confirming" | "confirmed" | "expired" | "cancelled" | "late_payment" | "conflict";

export interface SessionView {
  ref: string;
  channel: "web" | "admin" | "chat";
  status: SessionStatus;
  statusLabel: string;
  room: { id: string; label: string };
  bookingType: string;
  shift: string | null;
  checkinAt: string;
  checkoutAt: string;
  earlyHours: number;
  lateHours: number;
  numGuests: number;
  expiresAt: string;
  serverNow: string;
  remainingSeconds: number;
  amountDue: number;
  paidAmount: number;
  remaining: number;
  pricing: { basePrice: number | null; subtotal: number; promotion: { name: string; discount: number } | null; voucher: { codeMasked: string; label: string; discount: number } | null; total: number; payable: number; isDeposit: boolean } | null;
  /** PC-2: a promotion ended / changed before the guest paid — the hold was re-priced (Shopee-style banner). Null once paid. */
  priceNotice?: { message: string; oldPayable: number; newPayable: number; oldPromotion: string | null; newPromotion: string | null; reason: "PROMOTION_ENDED" | "PROMOTION_EDITED"; at: string } | null;
  guest: { name: string | null; phoneMasked: string | null; phone?: string | null; zalo?: string | null; instagram: string | null; facebook: string | null; note: string | null } | null;
  payment: { bankId: string | null; account: string | null; holderName: string | null; amount: number; reference: string; qrUrl: string | null } | null;
  bookingId: string | null;
  can: { editGuest: boolean; claimPaid: boolean; cancel: boolean };
  timeline: { event: string; label: string; at: string }[];
  version: number;
}

export interface Preview {
  pricing: { basePrice: number; surcharges: number; lines: { code: string; label: string; amount: number }[]; subtotal: number; promotion: { name: string | null; eligible: boolean; reason: string | null; discount: number } | null; voucher: { id: string; codeMasked: string; label: string; discount: number } | null; total: number };
  member: { tier: string | null; found: boolean | null } | null;
  vouchers: { id: string; codeMasked: string; value: number; label: string; expiresAt: string; code?: string | null }[];
}

export const LIVE_STATUSES: SessionStatus[] = ["holding", "awaiting_payment", "payment_claimed", "underpaid"];
export const TIER_LABEL: Record<string, string> = { not_member: "Khách mới", bronze: "Hội viên Đồng", silver: "Hội viên Bạc", gold: "Hội viên Vàng" };
