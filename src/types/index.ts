/** MP-3: premier = Every Inn Cầm Bá Thước (prop-02). Labels / colours: src/lib/roomClasses.ts */
export type RoomClass = "haven" | "signature" | "premier";

export type BookingType = "hourly" | "overnight" | "dayuse" | "custom";

import type { ChargeLine } from "@/lib/charges";
export type BookingStatus = "confirmed" | "pending" | "holding" | "cancelled" | "no_show";
/** Unified cancel flow: why a booking was closed. 'no_show' ⇔ status no_show, the rest ⇔ cancelled. */
export type ClosureReasonCode = "guest_cancel" | "no_show" | "property_cancel" | "staff_error" | "other";

export type DepositStatus = "none" | "deposit_paid" | "fully_paid";

export type LoyaltyTier = "new" | "bronze" | "silver" | "gold";

/** HK-1: the hourly housekeeper assigned to clean a booking. */
export interface HousekeeperChip {
  id: number;
  name: string | null;
}

export type StaffRole = "admin" | "receptionist" | "manager" | "partner" | "housekeeping";

export type LoyaltySyncStatus = "not_applicable" | "pending" | "synced" | "failed";

export interface BookingRulesConfig {
  min_hourly?: number;
  max_hourly_checkin: string;
  overnight_start?: string;
  overnight_max_checkout?: string;
  day_checkin?: string;
  day_checkout?: string;
  max_late_checkout_hours?: number;
  extra_hour_fee?: number;

  min_hourly_duration?: number;
  min_hourly_checkin?: string;
  overnight_earliest_start?: string;
  overnight_latest_start?: string;
  overnight_duration_hours?: number;
  dayuse_checkin_time?: string;
  dayuse_checkout_time?: string;
  cleaning_buffer_minutes?: number;
  standard_guests?: number;
}

export interface TierThreshold {
  min_spent: number;
  min_bookings: number;
}

export interface CdpTierInfo {
  min_spent: number;
  min_bookings?: number;
  discount_percent?: number;
  label?: string;
  perk?: string;
}

export type CdpTiersConfig = Record<LoyaltyTier, CdpTierInfo> | {
  bronze: TierThreshold;
  silver: TierThreshold;
  gold: TierThreshold;
};

export interface HourlySlotsConfig {
  slots: number[];
}

export interface Property {
  id: string;
  name: string;
  address: string;
  bank_id: string;
  bank_account: string;
  bank_holder_name: string;
  checkin_instruction?: string;
  wifi_ssid?: string;
  wifi_password?: string;
  telegram_chat_id?: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Room {
  id: string;
  property_id?: string;
  room_number: string;
  name: string;
  room_class: RoomClass;
  floor: number;
  area_sqm?: number;
  max_guests: number;
  sort_order?: number;
  is_active: number;
  amenities?: string[];
  images?: string[];
  description?: string;
  created_at?: string;
  updated_at?: string;
}

export interface PricingRule {
  id: number;
  property_id?: string;
  room_class: RoomClass;
  /** RP-3: set = this room's own list price (Core room pricing on); absent = the class rule */
  room_id?: string;
  booking_type: "combo3h" | "combo6h" | "overnight" | "dayroom" | Exclude<BookingType, "custom">;
  base_duration_hours?: number;
  base_price: number;
  extra_hour_fee: number;
  is_active?: number;
  created_at?: string;
  notes?: string;
}

export interface SurchargeRule {
  id: string;
  code: string;
  name: string;
  surcharge_type: "holiday" | "extra_guest" | "custom_fee";
  calc_mode: "percentage" | "fixed_amount";
  amount: number;
  unit_scope: "per_night" | "per_guest_night" | "per_booking";
  guest_threshold: number;
  start_date: string | null;
  end_date: string | null;
  applicable_days_of_week: number[];
  applicable_room_classes: RoomClass[];
  /** HS-1: optional room scope ([] = every room of the classes) */
  applicable_room_ids?: string[];
  applicable_booking_types: BookingType[];
  priority: number;
  is_active: number;
  notes?: string | null;
  version?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Staff {
  id: number;
  phone: string;
  full_name: string;
  role: StaffRole;
  is_active: number;
  last_login_at?: string;
  created_at: string;
  /** PTN-P: the JWT's `epoch` (= staff.session_epoch when it was issued; checked on portal routes) */
  session_epoch?: number;
  /** PTN-P: the JWT's `exp` (unix seconds) */
  session_exp?: number;
}

export interface StaffSession {
  token: string;
  staff_id: number;
  expires_at: string;
  created_at: string;
}

export interface Member {
  phone: string;
  /** CDP customer id (present on every Core-backed member response). */
  customerId?: string;
  /** CDP optimistic version (profile edits / phone change). */
  version?: number;
  full_name?: string;
  fullName?: string;
  total_bookings: number;
  totalBookings?: number;
  total_spent: number;
  totalSpent?: number;
  total_nights: number;
  totalNights?: number;
  first_booked_at?: string;
  last_booked_at?: string;
  lastBookedAt?: string;
  loyalty_tier: LoyaltyTier;
  loyaltyTier?: LoyaltyTier;
  preferred_room_class?: string;
  preferredRoomClass?: string;
  instagram?: string;
  facebook?: string;
  zalo?: string;
  internal_notes?: string;
  internalNotes?: string;
  is_blocked: number;
  isBlocked?: number;
  no_show_count?: number;
  noShowCount?: number;
  portal_opt_in: number;
  created_at?: string;
  updated_at?: string;
}

export interface ControlFields {
  created_at: string;
  created_by_staff_id?: number | null;
  created_by_staff_name?: string | null;
  updated_at: string;
  updated_by_staff_id?: number | null;
  updated_by_staff_name?: string | null;
  mod_no: number;
}

/** PTN-3: "Nguồn bán" chip — who sold the booking (null = direct). Gantt / roster / list rows. */
export interface PartnerChip {
  partnerId: number;
  name: string | null;
  requestRef: string | null;
  segmentIndex: number;
  segmentCount: number;
}

/** PTN-3: full attribution on the booking detail — money snapshot at approval. Commission: managers only. */
export interface PartnerAttribution extends PartnerChip {
  requestId: string | null;
  listPrice: number;
  serviceFeeBps: number;
  serviceFee: number;
  guestTotal: number;
  commissionBps: number;
  commission: number;
  /** PTN-P9: the quản lí set the commission by hand (absent on data from before the release) */
  commissionManual?: boolean;
  commissionReason?: string | null;
  commissionEditedBy?: string | null;
  commissionEditedAt?: string | null;
  commissionStatus: "provisional" | "earned" | "void";
}

export interface Booking extends ControlFields {
  id: string;
  /** booking channel (web | admin | chat | partner); null for legacy bookings */
  channel?: string | null;
  /** PTN-3: sold through a partner */
  partner?: PartnerAttribution | null;
  /** HK-1: who cleans the booking (staff see it; only managers change it) */
  housekeeper?: HousekeeperChip | null;
  /** HK-1: send as expectedVersion when changing the housekeeper (0 = never assigned) */
  housekeepingVersion?: number;
  /** JRN-1: booking journey (null for bookings made before journeys existed) */
  journeyId?: string | null;
  property_id: string;
  room_id: string;
  room_name?: string;
  room_class?: RoomClass;
  member_phone: string;
  member_name: string;
  num_guests: number;
  booking_type: BookingType;
  checkin_at: string; // ISO string
  checkout_at: string; // ISO string
  early_checkin_hours?: number;
  late_checkout_hours: number;
  instagram?: string;
  facebook?: string;
  zalo?: string;
  closing_note?: string;
  note?: string;
  status: BookingStatus;

  base_price: number;
  holiday_surcharge?: number;
  extra_guest_fee?: number;
  extra_fee: number;
  incidental_fee?: number;
  incidental_reason?: string | null;
  discount_amount: number;
  total_price: number;
  /** Owner rule 2026-12-15: final = room price + live charges (Core pricing.lines) */
  pricing_mode?: "fixed" | "rate_table";
  room_price?: number;
  live_charges?: number;
  price_lines?: PriceLine[];

  hold_expires_at?: string;
  payment_confirmed_at?: string;
  payment_confirmed_by?: number;
  door_code?: string;
  door_code_sent_at?: string;
  public_token?: string;
  cancelled_at?: string;
  cancel_reason?: string;
  cancelled_by?: number;
  cancelled_by_staff_name?: string | null;
  /** Stay charges added after the booking was created (+N hours, early / late, incidental). */
  charges?: ChargeLine[];
  /** Why the booking was closed (cancel or no-show). */
  closure_reason_code?: ClosureReasonCode | null;
  /** Money kept = received − refunded (ledger projection from Booking Core). */
  net_paid?: number;

  // Promotion tracking
  promotion_id?: string;
  promotion_code?: string;
  promotion_name?: string | null;

  // No-Show and Refund tracking
  no_show_at?: string;
  no_show_by?: number;
  no_show_by_staff_name?: string | null;
  no_show_reason?: string;
  refund_amount?: number;
  original_price?: number;

  // Deposit tracking
  is_deposit?: number;
  deposit_amount?: number;
  paid_amount?: number;
  remaining_amount?: number;
  deposit_due_date?: string | null;
  deposit_status?: DepositStatus;
  deposit_paid_at?: string | null;
  deposit_reminder_sent_at?: string | null;
  deposit_reminder_sent_by?: number;
  deposit_reminder_sent_by_staff_name?: string | null;
  remaining_paid_at?: string | null;
  remaining_paid_by?: number;
  remaining_paid_by_staff_name?: string | null;

  // Loyalty sync tracking (A-W8)
  loyalty_sync_status?: LoyaltySyncStatus;
  loyalty_tier?: string | null;
  loyalty_step?: number | null;
  loyalty_synced_at?: string | null;
  version?: number;
}

export * from "./promotions";

export interface RoomBlock {
  id: number;
  room_id: string;
  blocked_from: string;
  blocked_to: string;
  reason?: string;
  note?: string;
  created_by?: number;
  created_at: string;
}

export interface EventLog {
  id: number;
  event_type: string;
  entity_type: string;
  entity_id: string;
  payload: string;
  staff_id?: number;
  created_at: string;
}

// Gantt response types
/** One line of Core's price breakdown (pricing.lines). */
export interface PriceLine {
  code: string;
  label: string;
  amount: number;
}

export interface GanttBookingItem {
  id: string;
  /** LSB-5: "web" = the guest booked on the landing page by themself; PTN-3: "partner" */
  channel?: string | null;
  /** PTN-3: sold through a partner (chip on the bar / card); the detail carries the full attribution */
  partner?: PartnerChip | PartnerAttribution | null;
  /** HK-1 */
  housekeeper?: HousekeeperChip | null;
  /** HK-1: from the booking detail (expectedVersion for PUT /api/bookings/:id/housekeeping) */
  housekeepingVersion?: number;
  /** JRN-1: from the booking detail (manager link "🧭 Hành trình") */
  journeyId?: string | null;
  voucherCode?: string | null;
  roomId: string;
  guestName: string;
  phone: string;
  instagram?: string;
  facebook?: string;
  zalo?: string;
  bookingType: BookingType;
  checkinAt: string;
  checkoutAt: string;
  earlyCheckinHours?: number;
  lateCheckoutHours?: number;
  numGuests?: number;
  basePrice?: number;
  holidaySurcharge?: number;
  extraGuestFee?: number;
  extraFee?: number;
  incidentalFee?: number;
  incidentalReason?: string | null;
  discountAmount?: number;
  pricingMode?: "fixed" | "rate_table";
  roomPrice?: number;
  liveCharges?: number;
  priceLines?: PriceLine[];
  promotionName?: string | null;
  totalPrice: number;
  status: BookingStatus;
  note?: string;
  closingNote?: string;
  createdByStaffId?: number | null;
  createdByStaffName?: string | null;
  createdAt?: string;
  modNo?: number;
  version?: number;
  loyaltySyncStatus?: LoyaltySyncStatus;
  updatedAt?: string;
  updatedByStaffId?: number | null;
  updatedByStaffName?: string | null;
  noShowAt?: string;
  noShowBy?: number;
  noShowByStaffName?: string | null;
  noShowReason?: string;
  refundAmount?: number;
  originalPrice?: number;
  cancelledAt?: string;
  cancelledByStaffName?: string | null;
  charges?: ChargeLine[];
  cancelReason?: string;
  closureReasonCode?: ClosureReasonCode | null;
  /** received − refunded; for a closed booking this is the amount retained. */
  netPaid?: number;
  // Deposit fields
  isDeposit?: number;
  depositAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  depositDueDate?: string | null;
  depositStatus?: DepositStatus;
  depositPaidAt?: string | null;
  remainingPaidAt?: string | null;
  depositReminderSentAt?: string | null;
  ratePlanCode?: string;
  occupiedUntil?: string;
}

export interface GanttBlockItem {
  id: number | string;
  version?: number;
  roomId: string;
  blockedFrom: string;
  blockedTo: string;
  reason?: string;
  note?: string;
  createdByStaffId?: number;
  createdByStaffName?: string | null;
  /** stop_sell | maintenance | owner_stay | deep_cleaning (Booking Core, default maintenance) */
  blockType?: "stop_sell" | "maintenance" | "owner_stay" | "deep_cleaning";
  /** "released" = reopened by staff (history); absent / "active" on the Gantt. */
  status?: "active" | "released";
  createdAt?: string;
}

export interface GanttRoomData {
  id: string;
  /** MP-3: branch; the dashboard branch filter appears only when rooms of more than one branch are present */
  propertyId?: string;
  roomNumber: string;
  name: string;
  roomClass: RoomClass;
  floor: number;
  bookings: GanttBookingItem[];
  blocks: GanttBlockItem[];
  /** LSB-5: live holds (web guest / receptionist mid-checkout) — hatched bars with a countdown */
  holds?: GanttHoldItem[];
}

export interface GanttHoldItem {
  id: string;
  bookingType: string;
  checkinAt: string;
  checkoutAt: string;
  status: "active" | "awaiting_payment";
  expiresAt: string;
  payableAmount: number | null;
  channel: "web" | "admin" | "chat" | string;
  sessionId: string | null;
  guestNameMasked: string | null;
}

export interface GanttDataResponse {
  date?: string; // YYYY-MM-DD (when query is for a single day)
  month?: string; // YYYY-MM (when query is for a full month)
  daysInMonth?: number;
  rooms: GanttRoomData[];
}

export interface BookingsListResponse {
  bookings: Booking[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// Daily Roster (Operational Hub) Types
export interface DailyRosterNextCheckin {
  id: string;
  guestName: string;
  checkinAt: string;
  numGuests: number;
  bookingType: BookingType;
  status: "pending" | "confirmed";
  note?: string;
  closingNote?: string;
  gapMinutes: number;
}

export type CheckinGuideStatus = "pending" | "sent_auto" | "sent_manual";
export type HousekeepingStatus = "pending" | "cleaning" | "done";

export interface DailyRosterHousekeepingTask {
  refId: string;
  kind: "booking_checkout" | "owner_stay";
  roomId: string;
  roomName: string;
  roomNumber: string;
  roomClass: RoomClass;
  guestName: string;
  bookingType: BookingType | null;
  checkoutAt: string;
  turnoverStartAt: string;
  turnoverEndAt: string;
  lateCheckoutHours: number;
  note?: string;
  closingNote?: string;
  nextCheckin: DailyRosterNextCheckin | null;
  urgent: boolean;
  hkStatus?: HousekeepingStatus;
  hkUpdatedAt?: string | null;
  hkUpdatedByName?: string | null;
}

export interface DailyRosterItem {
  id: string;
  roomId: string;
  roomName: string;
  roomNumber: string;
  roomClass: RoomClass;
  floor: number;
  guestName: string;
  phone: string;
  instagram?: string;
  facebook?: string;
  zalo?: string;
  numGuests: number;
  bookingType: BookingType;
  checkinAt: string;
  checkoutAt: string;
  turnoverStartAt?: string;
  turnoverEndAt?: string;
  earlyCheckinHours?: number;
  totalPrice: number;
  remainingAmount?: number;
  /** Ledger projection — same numbers as the booking detail (absent only from an older Core). */
  paidAmount?: number;
  refundAmount?: number;
  netPaid?: number;
  isDeposit?: boolean;
  depositStatus?: DepositStatus;
  channel?: string | null;
  /** PTN-3: "Partner" label on the roster */
  partner?: PartnerChip | null;
  /** HK-1 */
  housekeeper?: HousekeeperChip | null;
  status: BookingStatus;
  doorCode?: string;
  doorCodeGate?: string | null;
  doorCodeLockbox?: string | null;
  doorCodeMissing?: Array<"gate" | "lockbox">;
  doorCodeSentAt?: string;
  checkinGuideStatus?: CheckinGuideStatus;
  checkinGuideSentAt?: string | null;
  checkinGuideSentByName?: string | null;
  hkStatus?: HousekeepingStatus;
  hkUpdatedAt?: string | null;
  hkUpdatedByName?: string | null;
  closingNote?: string;
  note?: string;
  nextCheckin?: DailyRosterNextCheckin | null;
  loyaltyTier?: LoyaltyTier;
  totalBookings?: number;
  lateCheckoutHours: number;
  createdAt?: string;
  createdByStaffId?: number | null;
  createdByStaffName?: string | null;
  updatedAt?: string;
  updatedByStaffId?: number | null;
  updatedByStaffName?: string | null;
  modNo?: number;
}

export interface DailyRosterSummary {
  totalCheckins: number;
  totalCheckouts: number;
  hourlyCount: number;
  overnightCount: number;
  dayuseCount: number;
  customCount: number;
  doorCodeMissingCount: number;
  pendingCheckinsCount?: number;
  guideUnsentCount?: number;
  hkDoneCount?: number;
  hkUrgentCount?: number;
}

export interface DailyRosterResponse {
  date: string; // YYYY-MM-DD
  summary: DailyRosterSummary;
  checkins: DailyRosterItem[];
  checkouts: DailyRosterItem[];
  /** Rooms locked (maintenance / stop-sell / owner stay / deep cleaning) during the day. */
  blocks?: (GanttBlockItem & { roomName?: string | null })[];
  housekeepingTasks: DailyRosterHousekeepingTask[];
}

// Pricing calculation models
export interface NightlyBreakdownItem {
  stayDate: string;
  businessDate?: string;
  baseRate?: number;
  basePrice?: number;
  holidayRuleId?: string | null;
  holidayRuleName?: string | null;
  holidaySurchargePercent?: number;
  holidaySurchargeAmount?: number;
  holidaySurcharge?: number;
  extraGuests?: number;
  extraGuestFee?: number;
}

export interface CappingWarning {
  exceeded?: boolean;
  exceedsThreshold?: boolean;
  excessAmount?: number;
  currentSubtotal?: number;
  suggestedRatePlanCode?: string;
  suggestedBookingType?: "overnight" | "dayuse";
  suggestedBasePrice?: number;
  savingAmount?: number;
  currentPrice?: number;
  suggestedPrice?: number;
  message?: string;
}

export interface CalculatedPricing {
  basePrice: number;
  holidaySurcharge: number;
  totalExtraFee: number;
  extraGuestFee: number;
  discountAmount: number;
  totalPrice: number;
  nightlyBreakdown?: NightlyBreakdownItem[];
  cappingWarning?: CappingWarning;
}

export interface CreateBookingPayload {
  roomId: string;
  phone: string;
  name: string;
  instagram?: string;
  facebook?: string;
  zalo?: string;
  bookingType: BookingType;
  checkinAt: string;
  checkoutAt: string;
  earlyCheckinHours?: number;
  lateCheckoutHours?: number;
  numGuests?: number;
  customPrice?: number;
  promotionId?: string | null;
  promotionCode?: string | null;
  discountAmount?: number;
  note?: string;
  closingNote: string;
  status?: BookingStatus;
  isDeposit?: boolean;
  depositAmount?: number;
  depositDueDate?: string | null;
}
