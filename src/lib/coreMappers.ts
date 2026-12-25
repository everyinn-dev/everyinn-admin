/**
 * Core DTO → legacy Admin UI shapes.
 *
 * The Admin UI was built against the old direct-SQL route handlers. Instead of rewriting every component in
 * one go, the BFF keeps the JSON shapes the UI already consumes and translates the Core contracts here.
 * Core timestamps are UTC ISO strings (same as legacy rows), so they pass through unchanged.
 */
import type { ChargeLine } from "./charges";
import type {
  PartnerAttribution,
  PartnerChip,
  HousekeeperChip,
  Booking,
  BookingRulesConfig,
  BookingStatus,
  BookingType,
  CappingWarning,
  ClosureReasonCode,
  CdpTiersConfig,
  DailyRosterItem,
  DailyRosterResponse,
  DepositStatus,
  GanttBlockItem,
  GanttBookingItem,
  GanttHoldItem,
  GanttRoomData,
  LoyaltyTier,
  Member,
  NightlyBreakdownItem,
  PricingRule,
  Room,
  RoomClass,
  SurchargeRule,
} from "@/types";
import type { DiscountType, Promotion, PromotionCategory, PromotionBadgeColor } from "@/types/promotions";

// ───────────────────────── Booking Core DTOs (subset the BFF reads) ─────────────────────────

export interface CoreRoom {
  id: string;
  /** MP-2: branch (Booking Core properties.id) */
  propertyId?: string;
  roomNumber: string;
  name: string;
  roomClass: RoomClass;
  floor: number;
  areaSqm: number | null;
  maxGuests: number;
  sortOrder: number;
  isActive: boolean;
  version: number;
  amenities?: string[];
  images?: string[];
  description?: string;
}

export type CoreRoomDto = CoreRoom;

export interface CoreBlock {
  id: string;
  roomId: string;
  roomName: string | null;
  roomClass: string | null;
  blockedFrom: string;
  blockedTo: string;
  reason: string | null;
  note: string | null;
  status: "active" | "released";
  blockType?: "stop_sell" | "maintenance" | "owner_stay" | "deep_cleaning";
  /** Core returns a `{ id, name }` staff reference, not a bare id. */
  createdBy: { id: number; name: string | null } | null;
  createdAt: string;
  releasedAt: string | null;
  releasedBy: { id: number; name: string | null } | null;
  releaseReason: string | null;
  version: number;
}

export interface CoreGanttBooking {
  /** LSB-5: booking-session channel (web | admin | chat); PTN-3: partner; null for legacy bookings */
  channel?: string | null;
  /** PTN-3 (Booking Core GanttBooking.partner) */
  partner?: PartnerChip | null;
  /** HK-1 (Booking Core GanttBooking.housekeeper) */
  housekeeper?: HousekeeperChip | null;
  voucherCode?: string | null;
  id: string;
  roomId: string;
  guestName: string;
  phone: string;
  instagram: string | null;
  facebook: string | null;
  zalo: string | null;
  closingNote: string | null;
  note: string | null;
  bookingType: GanttBookingItem["bookingType"];
  ratePlanCode: string;
  checkinAt: string;
  checkoutAt: string;
  earlyCheckinHours?: number;
  lateCheckoutHours?: number;
  occupiedUntil: string;
  basePrice?: number;
  holidaySurcharge?: number;
  extraGuestFee?: number;
  extraFee?: number;
  incidentalFee?: number;
  incidentalReason?: string | null;
  discountAmount?: number;
  promotionName?: string | null;
  totalPrice: number;
  status: "pending" | "confirmed";
  loyaltySyncStatus: "not_applicable" | "pending" | "synced";
  isDeposit: 0 | 1;
  depositAmount: number;
  paidAmount: number;
  refundAmount?: number;
  netPaid?: number;
  remainingAmount: number;
  depositDueDate: string | null;
  depositStatus: "none" | "deposit_paid" | "fully_paid";
  depositPaidAt: string | null;
  depositReminderSentAt: string | null;
  remainingPaidAt: string | null;
  modNo: number;
  version: number;
}

export interface CoreGantt {
  date?: string;
  month?: string;
  daysInMonth?: number;
  range: { from: string; to: string };
  bookingsVersion: number;
  rooms: Array<CoreRoom & { bookings: CoreGanttBooking[]; blocks: CoreBlock[]; holds?: GanttHoldItem[] }>;
}

export interface CoreRateRule {
  id: string | number;
  propertyId?: string;
  roomClass: RoomClass;
  ratePlanCode: "combo3h" | "combo6h" | "overnight" | "dayroom" | "custom" | string;
  bookingType?: Exclude<BookingType, "custom">;
  baseDurationHours?: number;
  basePrice: number;
  extraHourFee: number;
  isActive: boolean;
  version: number;
  updatedAt: string;
  notes?: string;
}

export type CorePricingRuleDto = CoreRateRule;

/** Booking Core SurchargeRule (contracts/booking-core.openapi.json). Legacy names kept optional for old mocks. */
export interface CoreSurchargeRuleDto {
  id: string;
  code?: string;
  name: string;
  propertyId?: string;
  ruleType?: "holiday" | "extra_guest" | "custom_fee" | "early_checkin" | "late_checkout" | "custom";
  calcMethod?: "percentage" | "fixed_amount";
  chargeUnit?: "per_night" | "per_stay" | "per_guest_night" | "per_guest_stay";
  surchargeType?: "holiday" | "extra_guest" | "custom_fee";
  calcMode?: "percentage" | "fixed_amount";
  amount: number;
  unitScope?: "per_night" | "per_guest_night" | "per_booking";
  guestThreshold?: number;
  /** HS-1: optional room scope ([] = every room of applicableRoomClasses) */
  applicableRoomIds?: string[];
  startDate: string | null;
  endDate: string | null;
  applicableDaysOfWeek: number[];
  applicableRoomClasses: RoomClass[];
  applicableBookingTypes: BookingType[];
  priority: number;
  isActive: boolean;
  notes?: string | null;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CoreSurchargeRulesListResponse {
  surchargeRules: CoreSurchargeRuleDto[];
  total: number;
}

export interface CoreSurchargeRuleEnvelope {
  surchargeRule: CoreSurchargeRuleDto;
}

/** RP-3: Booking Core RoomRate — one room's own list price for one rate plan. */
export interface CoreRoomRate {
  id: string;
  propertyId: string;
  roomId: string;
  ratePlanCode: string;
  basePrice: number;
  version: number;
}

export interface CoreCatalog {
  catalogVersion: number | string;
  property?: { id: string; name: string; address: string } | null;
  rooms: CoreRoom[];
  rateRules?: CoreRateRule[];
  pricingRules?: CoreRateRule[];
  surchargeRules?: CoreSurchargeRuleDto[];
  /** RP-3: Booking Core booking_configs.room_pricing (absent on an older Core = off) */
  roomPricing?: { enabled: boolean };
  /** RP-3: active per-room list prices (priced only while roomPricing.enabled) */
  roomRates?: CoreRoomRate[];
  bookingRules: BookingRulesConfig & { max_stay_hours?: number; require_social_account?: boolean; version?: number };
  hourlyCheckinSlots: { slots: number[]; version?: number; minHour?: number; maxHour?: number };
  inventoryPolicy: { slotMinutes?: number; turnoverMinutes?: number; turnoverBufferMinutes?: number; conflictRule?: string; timezone?: string };
  promotionCategories?: unknown[];
  activePromotions?: unknown[];
}

// ───────────────────────── CDP Core DTOs ─────────────────────────

export type CoreTier = "not_member" | "bronze" | "silver" | "gold";

export interface CoreCustomer {
  customerId: string;
  phone: string | null;
  phoneNational: string | null;
  fullName: string | null;
  instagram: string | null;
  facebook: string | null;
  zalo: string | null;
  internalNotes: string | null;
  preferredRoomClass: string | null;
  isBlocked: boolean;
  marketingConsent: "unknown" | "granted" | "denied";
  loyalty: {
    tier: CoreTier;
    tierRuleVersion: string;
    lifetimeBookingCount: number;
    nextTier: { code: CoreTier; remainingBookings: number } | null;
    cancelledCount: number;
    noShowCount: number;
    firstCountedAt: string | null;
    lastCountedAt: string | null;
    stamp: {
      status: "none" | "active" | "completed" | "expired";
      programCode: string;
      currentStep: number;
      maxSteps: number;
      startsAt: string | null;
      expiresAt: string | null;
      nextMilestoneStep: number | null;
      milestones: Array<{ step: number; label: string; status: "reached" | "upcoming" }>;
      cycleId: string | null;
    };
    rulesVersion: string;
  };
  legacy: { totalSpent: number | null; totalBookings: number | null; loyaltyTier: string | null; note: string };
  reconciliationStatus: "ok" | "needs_review" | "social_only";
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CoreLoyaltyRules {
  rulesVersion: string;
  tierRules: { basis: string; tiers: Array<{ code: CoreTier; minBookings: number; maxBookings: number | null }> };
  stampProgram: {
    programCode: string;
    cycleLifetimeDays: number;
    maxSteps: number;
    milestones: Array<{ step: number; rewardType: "fixed_discount"; rewardValue: number; label: string }>;
  };
}

// ───────────────────────── Mappers ─────────────────────────

const nz = <T>(v: T | null | undefined): T | undefined => (v === null || v === undefined ? undefined : v);

export function toLegacyRoom(r: CoreRoom, propertyId = "every-inn"): Room {
  return {
    id: r.id,
    property_id: r.propertyId ?? propertyId,
    room_number: r.roomNumber || r.name,
    name: r.name,
    room_class: r.roomClass,
    floor: r.floor,
    area_sqm: nz(r.areaSqm),
    max_guests: r.maxGuests,
    sort_order: r.sortOrder ?? 0,
    is_active: r.isActive ? 1 : 0,
    amenities: r.amenities,
    images: r.images,
    description: r.description,
    created_at: "",
    updated_at: "",
  };
}

export function toLegacyPricingRule(r: CoreRateRule, propertyId = "every-inn", index = 0): PricingRule | null {
  if (r.ratePlanCode === "custom") return null;
  return {
    id: typeof r.id === "number" ? r.id : index + 1,
    property_id: r.propertyId ?? propertyId,
    room_class: r.roomClass,
    booking_type: (r.bookingType || r.ratePlanCode) as any,
    base_duration_hours: r.baseDurationHours,
    base_price: r.basePrice,
    extra_hour_fee: r.extraHourFee,
    is_active: r.isActive ? 1 : 0,
    created_at: r.updatedAt,
    notes: r.notes,
  };
}

/**
 * RP-3: per-room pricing rules for the booking-form estimate. Only while Core prices by room
 * (`catalog.roomPricing.enabled`): each room rate becomes a clone of its class rule (same plan, same branch) with
 * `room_id` set and the room's own `base_price`. Ids are offset so they never collide with the class rules.
 */
export function toLegacyRoomPricingRules(catalog: CoreCatalog, propertyId = "every-inn"): PricingRule[] {
  if (!catalog.roomPricing?.enabled) return [];
  const classRules = (catalog.rateRules || catalog.pricingRules || []).filter((r) => r.isActive);
  const rooms = new Map(catalog.rooms.map((r) => [r.id, r]));
  const out: PricingRule[] = [];
  for (const rate of catalog.roomRates ?? []) {
    const room = rooms.get(rate.roomId);
    if (!room) continue;
    const classRule = classRules.find(
      (r) => r.roomClass === room.roomClass && r.ratePlanCode === rate.ratePlanCode && (!r.propertyId || r.propertyId === rate.propertyId)
    );
    const legacy = classRule ? toLegacyPricingRule(classRule, propertyId) : null;
    if (!legacy) continue;
    out.push({ ...legacy, id: 100_000 + out.length + 1, room_id: room.id, base_price: rate.basePrice });
  }
  return out;
}

/** HS-1: Core chargeUnit → legacy unit_scope (same table as src/lib/surchargeFields.ts). */
const UNIT_FROM_CORE: Record<string, "per_night" | "per_guest_night" | "per_booking"> = {
  per_night: "per_night",
  per_guest_night: "per_guest_night",
  per_stay: "per_booking",
  per_guest_stay: "per_guest_night",
};

export function toLegacySurchargeRule(s: CoreSurchargeRuleDto): SurchargeRule {
  return {
    id: s.id,
    code: s.code ?? "",
    name: s.name,
    surcharge_type: (s.ruleType ?? s.surchargeType ?? "custom_fee") as SurchargeRule["surcharge_type"],
    calc_mode: s.calcMethod ?? s.calcMode ?? "percentage",
    amount: s.amount,
    unit_scope: s.chargeUnit ? (UNIT_FROM_CORE[s.chargeUnit] ?? "per_night") : (s.unitScope ?? "per_night"),
    guest_threshold: s.guestThreshold ?? 2,
    start_date: s.startDate,
    end_date: s.endDate,
    applicable_days_of_week: s.applicableDaysOfWeek || [0, 1, 2, 3, 4, 5, 6],
    // HS-1: [] = every class (any branch)
    applicable_room_classes: s.applicableRoomClasses?.length ? s.applicableRoomClasses : ["haven", "signature", "premier"],
    applicable_room_ids: s.applicableRoomIds ?? [],
    applicable_booking_types: s.applicableBookingTypes || ["hourly", "overnight", "dayuse", "custom"],
    priority: s.priority ?? 0,
    is_active: s.isActive ? 1 : 0,
    notes: s.notes,
    version: s.version ?? 1,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
  };
}

export function toGanttBooking(b: CoreGanttBooking): GanttBookingItem & {
  version: number;
  ratePlanCode: string;
  occupiedUntil: string;
  loyaltySyncStatus: CoreGanttBooking["loyaltySyncStatus"];
} {
  return {
    id: b.id,
    roomId: b.roomId,
    guestName: b.guestName,
    phone: b.phone,
    instagram: nz(b.instagram),
    facebook: nz(b.facebook),
    zalo: nz(b.zalo),
    closingNote: nz(b.closingNote),
    note: nz(b.note),
    bookingType: b.bookingType,
    checkinAt: b.checkinAt,
    checkoutAt: b.checkoutAt,
    earlyCheckinHours: b.earlyCheckinHours,
    lateCheckoutHours: b.lateCheckoutHours,
    basePrice: b.basePrice,
    holidaySurcharge: b.holidaySurcharge,
    extraGuestFee: b.extraGuestFee,
    extraFee: b.extraFee,
    incidentalFee: b.incidentalFee ?? (b as any).incidental_fee ?? 0,
    incidentalReason: b.incidentalReason ?? (b as any).incidental_reason ?? null,
    discountAmount: b.discountAmount,
    promotionName: b.promotionName,
    totalPrice: b.totalPrice,
    status: b.status,
    isDeposit: b.isDeposit,
    depositAmount: b.depositAmount,
    paidAmount: b.paidAmount,
    refundAmount: b.refundAmount,
    netPaid: b.netPaid,
    remainingAmount: b.remainingAmount,
    depositDueDate: nz(b.depositDueDate),
    depositStatus: b.depositStatus,
    depositPaidAt: nz(b.depositPaidAt),
    depositReminderSentAt: nz(b.depositReminderSentAt),
    remainingPaidAt: nz(b.remainingPaidAt),
    channel: b.channel ?? null,
    partner: b.partner ?? null,
    housekeeper: b.housekeeper ?? null,
    voucherCode: b.voucherCode ?? null,
    modNo: b.modNo,
    version: b.version,
    ratePlanCode: b.ratePlanCode,
    occupiedUntil: b.occupiedUntil,
    loyaltySyncStatus: b.loyaltySyncStatus,
  };
}

export function toGanttBlock(b: CoreBlock): GanttBlockItem & { version: number } {
  return {
    id: b.id,
    roomId: b.roomId,
    blockedFrom: b.blockedFrom,
    blockedTo: b.blockedTo,
    reason: nz(b.reason),
    note: nz(b.note),
    createdByStaffId: b.createdBy?.id,
    createdByStaffName: b.createdBy?.name ?? null,
    blockType: b.blockType ?? "maintenance",
    createdAt: b.createdAt,
    version: b.version,
  };
}

export function toLegacyRoomBlock(b: CoreBlock) {
  return {
    id: b.id,
    room_id: b.roomId,
    room_name: b.roomName,
    room_class: b.roomClass,
    blocked_from: b.blockedFrom,
    blocked_to: b.blockedTo,
    reason: b.reason,
    note: b.note,
    status: b.status,
    block_type: b.blockType ?? "maintenance",
    created_by: b.createdBy?.id ?? null,
    created_by_staff_name: b.createdBy?.name ?? null,
    created_at: b.createdAt,
    released_at: b.releasedAt,
    released_by_staff_name: b.releasedBy?.name ?? null,
    release_reason: b.releaseReason,
    version: b.version,
  };
}

export function toGanttRoom(r: CoreGantt["rooms"][number], includeDetail: boolean): GanttRoomData {
  return {
    id: r.id,
    propertyId: r.propertyId,
    roomNumber: r.roomNumber,
    name: r.name,
    roomClass: r.roomClass,
    floor: r.floor,
    bookings: r.bookings.map((b) => {
      const item = toGanttBooking(b);
      if (includeDetail) return item;
      const { id, roomId, guestName, phone, instagram, facebook, zalo, closingNote, bookingType, checkinAt, checkoutAt, totalPrice, status, note, version, occupiedUntil, loyaltySyncStatus, ratePlanCode, channel, partner, housekeeper } = item;
      return { id, roomId, guestName, phone, instagram, facebook, zalo, closingNote, bookingType, checkinAt, checkoutAt, totalPrice, status, note, version, occupiedUntil, loyaltySyncStatus, ratePlanCode, channel, partner, housekeeper } as GanttBookingItem;
    }),
    blocks: r.blocks.map(toGanttBlock),
    holds: (r.holds ?? []).map(({ id, bookingType, checkinAt, checkoutAt, status, expiresAt, payableAmount, channel, sessionId, guestNameMasked }) => ({ id, bookingType, checkinAt, checkoutAt, status, expiresAt, payableAmount, channel, sessionId, guestNameMasked })),
  };
}

export function toLegacyTier(t: CoreTier): "new" | "bronze" | "silver" | "gold" {
  return t === "not_member" ? "new" : t;
}

export function toLegacyMemberResponse(c: CoreCustomer) {
  return {
    phone: c.phoneNational ?? c.phone ?? "",
    customerId: c.customerId,
    fullName: c.fullName,
    instagram: c.instagram,
    facebook: c.facebook,
    zalo: c.zalo,
    totalBookings: c.loyalty.lifetimeBookingCount,
    totalSpent: c.legacy.totalSpent ?? 0,
    totalNights: 0,
    loyaltyTier: toLegacyTier(c.loyalty.tier),
    preferredRoomClass: c.preferredRoomClass,
    lastBookedAt: c.loyalty.lastCountedAt,
    isBlocked: c.isBlocked ? 1 : 0,
    noShowCount: c.loyalty.noShowCount,
    internalNotes: c.internalNotes,
    version: c.version,
    loyalty: c.loyalty,
    reconciliationStatus: c.reconciliationStatus,
  };
}

/** CDP `POST /internal/v1/customers/search` hit (contracts/cdp-core.openapi.json CustomerSearchHit). */
export interface CoreCustomerSearchHit {
  customerId: string;
  fullName: string | null;
  phone: string | null;
  phoneNational: string | null;
  instagram: string | null;
  facebook: string | null;
  zalo: string | null;
  tier: CoreTier;
  lifetimeBookingCount: number;
  noShowCount: number;
  isBlocked: boolean;
  lastBookingAt: string | null;
  lastRoomClass: string | null;
  matchedField: "facebook" | "instagram" | "zalo" | "name" | "phone" | null;
  matchedValue: string | null;
  version: number;
}

/** Search hit → dropdown row + the legacy `Member` shape the booking forms autofill from. */
export function toMemberSearchHit(h: CoreCustomerSearchHit) {
  return {
    customerId: h.customerId,
    matchedField: h.matchedField,
    matchedValue: h.matchedValue,
    lastBookingAt: h.lastBookingAt,
    lastRoomClass: h.lastRoomClass,
    member: {
      phone: h.phoneNational ?? h.phone ?? "",
      customerId: h.customerId,
      fullName: h.fullName,
      instagram: h.instagram,
      facebook: h.facebook,
      zalo: h.zalo,
      totalBookings: h.lifetimeBookingCount,
      loyaltyTier: toLegacyTier(h.tier),
      preferredRoomClass: h.lastRoomClass,
      lastBookedAt: h.lastBookingAt,
      isBlocked: h.isBlocked ? 1 : 0,
      noShowCount: h.noShowCount,
      version: h.version,
    },
  };
}

export function toLegacyCdpTiers(rules: CoreLoyaltyRules) {
  const out: Record<string, { min_spent: number; min_bookings: number }> = {};
  for (const t of rules.tierRules.tiers) {
    if (t.code === "not_member") continue;
    out[t.code] = { min_spent: 0, min_bookings: t.minBookings };
  }
  return out;
}

export function daysInMonthOf(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

// ───────────────────────── Booking list/detail (A-W1a) ─────────────────────────

export interface CoreStaffRef {
  id: number;
  name: string | null;
}

export interface CoreBookingDto {
  id: string;
  /** booking channel (web | admin | chat | partner) */
  channel?: string | null;
  /** PTN-3: attribution snapshot (null = direct) */
  partner?: PartnerAttribution | null;
  /** HK-1 */
  housekeeper?: HousekeeperChip | null;
  housekeepingVersion?: number;
  /** JRN-1 */
  journeyId?: string | null;
  propertyId: string;
  roomId: string;
  roomName: string | null;
  roomNumber: string | null;
  roomClass: RoomClass;
  customerId: string | null;
  guest: {
    phone: string | null;
    phoneDisplay: string;
    contactRaw: string;
    name: string;
    instagram: string | null;
    facebook: string | null;
    zalo: string | null;
  };
  numGuests: number;
  bookingType: BookingType;
  ratePlanCode: string;
  checkinAt: string;
  checkoutAt: string;
  earlyCheckinHours?: number;
  occupiedUntil: string;
  lateCheckoutHours: number;
  status: BookingStatus;
  source: string;
  note: string | null;
  closingNote: string | null;
  pricing: {
    basePrice: number;
    extraFee: number;
    holidaySurcharge?: number;
    extraGuestFee?: number;
    incidentalFee?: number;
    incidentalReason?: string | null;
    promotionDiscount: number;
    loyaltyDiscount: number;
    discountAmount: number;
    totalPrice: number;
    originalPrice: number | null;
    isFinal: boolean;
    pricingMode?: "fixed" | "rate_table";
    roomPrice?: number;
    liveCharges?: number;
    lines?: Array<{ code: string; label: string; amount: number }>;
  };
  promotion: { id: string; code: string | null; name: string; version: number; discountAmount: number } | null;
  loyalty: {
    syncStatus: "not_applicable" | "pending" | "synced";
    step: number | null;
    tier: string | null;
    syncedAt: string | null;
  };
  financial: {
    isDeposit: boolean;
    depositAmount: number;
    paidAmount: number;
    refundAmount: number;
    /** received − refunded */
    netPaid: number;
    remainingAmount: number;
    depositStatus: DepositStatus;
    depositDueDate: string | null;
    depositPaidAt: string | null;
    depositReminderSentAt: string | null;
    depositReminderSentBy: CoreStaffRef | null;
    remainingPaidAt: string | null;
    remainingPaidBy: CoreStaffRef | null;
  };
  /** Stay charges: +N hours, early check-in, late check-out, incidental (Booking Core `charges[]`). */
  charges: ChargeLine[];
  lifecycle: {
    confirmedAt: string | null;
    cancelledAt: string | null;
    cancelledBy: CoreStaffRef | null;
    cancelReason: string | null;
    closureReasonCode?: ClosureReasonCode | null;
    noShowAt: string | null;
    noShowBy: CoreStaffRef | null;
    noShowReason: string | null;
  };
  control: {
    version: number;
    createdAt: string;
    createdBy: CoreStaffRef | null;
    updatedAt: string;
    updatedBy: CoreStaffRef | null;
  };
}

export interface CoreBookingListResponse {
  bookings: CoreBookingDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CoreBookingEnvelope {
  booking: CoreBookingDto;
  replayed?: boolean;
}

export interface CoreQuoteResponse {
  quote: {
    subtotal: number;
    totalBeforeLoyalty: number;
    estimatedTotal: number;
    promotion: { id: string | null; code: string | null; eligible: boolean; reason: string | null; discount: number } | null;
    pricingBreakdown?: {
      basePrice: number;
      holidaySurcharge: number;
      extraGuestFee: number;
      extraFee: number;
      discountAmount: number;
      totalPrice: number;
    };
    nightlyBreakdown?: NightlyBreakdownItem[];
    cappingWarning?: CappingWarning;
  };
  availability: { available: boolean; conflicts: Array<{ conflictType: string; message: string }> };
}

const u = <T>(v: T | null | undefined): T | undefined => (v === null || v === undefined ? undefined : v);

export function toLegacyBookingRow(d: CoreBookingDto): Booking {
  const { guest: g, pricing: p, financial: f, lifecycle: l, control: c } = d;
  return {
    id: d.id,
    channel: d.channel ?? null,
    partner: d.partner ?? null,
    housekeeper: d.housekeeper ?? null,
    housekeepingVersion: d.housekeepingVersion ?? 0,
    journeyId: d.journeyId ?? null,
    property_id: d.propertyId,
    room_id: d.roomId,
    room_name: u(d.roomName),
    room_class: d.roomClass,
    member_phone: g.phoneDisplay || g.contactRaw,
    member_name: g.name,
    num_guests: d.numGuests,
    booking_type: d.bookingType,
    checkin_at: d.checkinAt,
    checkout_at: d.checkoutAt,
    early_checkin_hours: d.earlyCheckinHours,
    late_checkout_hours: d.lateCheckoutHours,
    instagram: u(g.instagram),
    facebook: u(g.facebook),
    zalo: u(g.zalo),
    closing_note: u(d.closingNote),
    note: u(d.note),
    status: d.status,

    base_price: p.basePrice,
    holiday_surcharge: p.holidaySurcharge,
    extra_guest_fee: p.extraGuestFee,
    extra_fee: p.extraFee,
    incidental_fee: p.incidentalFee ?? (p as any).incidental_fee ?? 0,
    incidental_reason: p.incidentalReason ?? (p as any).incidental_reason ?? null,
    discount_amount: p.discountAmount,
    total_price: p.totalPrice,
    pricing_mode: p.pricingMode,
    room_price: p.roomPrice,
    live_charges: p.liveCharges,
    price_lines: Array.isArray(p.lines) ? p.lines.map((l) => ({ code: l.code, label: l.label, amount: l.amount })) : undefined,
    original_price: u(p.originalPrice),

    promotion_id: u(d.promotion?.id),
    promotion_code: u(d.promotion?.code),
    promotion_name: u(d.promotion?.name),

    charges: d.charges ?? [],
    cancelled_at: u(l.cancelledAt),
    cancel_reason: u(l.cancelReason),
    cancelled_by: u(l.cancelledBy?.id),
    cancelled_by_staff_name: l.cancelledBy?.name ?? null,
    closure_reason_code: l.closureReasonCode ?? null,
    net_paid: f.netPaid ?? f.paidAmount - f.refundAmount,
    no_show_at: u(l.noShowAt),
    no_show_by: u(l.noShowBy?.id),
    no_show_by_staff_name: l.noShowBy?.name ?? null,
    no_show_reason: u(l.noShowReason),
    refund_amount: f.refundAmount,

    is_deposit: f.isDeposit ? 1 : 0,
    deposit_amount: f.depositAmount,
    paid_amount: f.paidAmount,
    remaining_amount: f.remainingAmount,
    deposit_due_date: u(f.depositDueDate),
    deposit_status: f.depositStatus,
    deposit_paid_at: u(f.depositPaidAt),
    deposit_reminder_sent_at: u(f.depositReminderSentAt),
    deposit_reminder_sent_by: u(f.depositReminderSentBy?.id),
    deposit_reminder_sent_by_staff_name: f.depositReminderSentBy?.name ?? null,
    remaining_paid_at: u(f.remainingPaidAt),
    remaining_paid_by: u(f.remainingPaidBy?.id),
    remaining_paid_by_staff_name: f.remainingPaidBy?.name ?? null,

    // ControlFields
    created_at: c.createdAt,
    created_by_staff_id: c.createdBy?.id ?? null,
    created_by_staff_name: c.createdBy?.name ?? null,
    updated_at: c.updatedAt,
    updated_by_staff_id: c.updatedBy?.id ?? null,
    updated_by_staff_name: c.updatedBy?.name ?? null,
    mod_no: c.version,
    version: c.version,

    // Loyalty sync tracking (A-W8)
    loyalty_sync_status: d.loyalty?.syncStatus ?? "not_applicable",
    loyalty_tier: d.loyalty?.tier ?? null,
    loyalty_step: d.loyalty?.step ?? null,
    loyalty_synced_at: d.loyalty?.syncedAt ?? null,
  };
}

// ───────────────────────── Daily Roster & Deposit Reminders (A-W3) ─────────────────────────

export interface CoreRosterNextCheckin {
  id: string;
  guestName: string;
  checkinAt: string;
  numGuests: number;
  bookingType: BookingType;
  status: "pending" | "confirmed";
  note: string | null;
  closingNote: string | null;
  gapMinutes: number;
}

export interface CoreRosterHousekeepingTask {
  refId: string;
  kind: "booking_checkout" | "owner_stay";
  roomId: string;
  roomName: string | null;
  roomNumber: string | null;
  roomClass: RoomClass;
  guestName: string;
  bookingType: BookingType | null;
  checkoutAt: string;
  turnoverStartAt: string;
  turnoverEndAt: string;
  lateCheckoutHours: number;
  note: string | null;
  closingNote: string | null;
  nextCheckin: CoreRosterNextCheckin | null;
  urgent: boolean;
}

export interface CoreRosterItem {
  id: string;
  roomId: string;
  roomName: string | null;
  roomNumber: string | null;
  roomClass: RoomClass;
  guestName: string;
  phone: string;
  instagram: string | null;
  facebook: string | null;
  zalo: string | null;
  numGuests?: number;
  bookingType: BookingType;
  ratePlanCode: string;
  checkinAt: string;
  checkoutAt: string;
  turnoverStartAt: string;
  turnoverEndAt: string;
  earlyCheckinHours?: number;
  lateCheckoutHours: number;
  totalPrice: number;
  remainingAmount: number;
  paidAmount?: number;
  refundAmount?: number;
  netPaid?: number;
  isDeposit?: boolean;
  depositStatus?: "none" | "deposit_paid" | "fully_paid";
  channel?: string | null;
  /** PTN-3 (Booking Core RosterItem.partner) */
  partner?: PartnerChip | null;
  /** HK-1 */
  housekeeper?: HousekeeperChip | null;
  status: BookingStatus;
  loyaltySyncStatus: "not_applicable" | "pending" | "synced";
  loyaltyTier: string | null;
  loyaltyStep: number | null;
  closingNote: string | null;
  note: string | null;
  nextCheckin?: CoreRosterNextCheckin | null;
  createdAt: string;
  createdBy: CoreStaffRef | null;
  updatedAt: string;
  version: number;
}

export interface CoreDailyRosterResponse {
  date: string;
  summary: {
    totalCheckins: number;
    totalCheckouts: number;
    hourlyCount: number;
    overnightCount: number;
    dayuseCount: number;
    customCount: number;
    loyaltyPendingCount?: number;
  };
  checkins: CoreRosterItem[];
  checkouts: CoreRosterItem[];
  blocks?: CoreBlock[];
  housekeepingTasks?: CoreRosterHousekeepingTask[];
}

export interface CoreDepositRemindersResponse {
  reminders: CoreBookingDto[];
  count: number;
  today: string;
}

function mapNextCheckin(n: CoreRosterNextCheckin | null | undefined): DailyRosterItem["nextCheckin"] {
  if (!n) return null;
  return {
    id: n.id,
    guestName: n.guestName,
    checkinAt: n.checkinAt,
    numGuests: n.numGuests,
    bookingType: n.bookingType,
    status: n.status,
    note: u(n.note),
    closingNote: u(n.closingNote),
    gapMinutes: n.gapMinutes,
  };
}

export function toDailyRosterItem(item: CoreRosterItem): DailyRosterItem {
  const floor = item.roomNumber ? parseInt(item.roomNumber[0], 10) || 1 : 1;
  return {
    id: item.id,
    roomId: item.roomId,
    roomName: item.roomName || item.roomId,
    roomNumber: item.roomNumber || "",
    roomClass: item.roomClass,
    floor,
    guestName: item.guestName,
    phone: item.phone,
    instagram: u(item.instagram),
    facebook: u(item.facebook),
    zalo: u(item.zalo),
    numGuests: item.numGuests ?? 2,
    bookingType: item.bookingType,
    checkinAt: item.checkinAt,
    checkoutAt: item.checkoutAt,
    turnoverStartAt: item.turnoverStartAt,
    turnoverEndAt: item.turnoverEndAt,
    earlyCheckinHours: item.earlyCheckinHours ?? 0,
    totalPrice: item.totalPrice,
    remainingAmount: item.remainingAmount ?? 0,
    paidAmount: item.paidAmount,
    refundAmount: item.refundAmount,
    netPaid: item.netPaid,
    isDeposit: item.isDeposit ?? false,
    depositStatus: item.depositStatus ?? "none",
    channel: item.channel ?? null,
    partner: item.partner ?? null,
    housekeeper: item.housekeeper ?? null,
    status: item.status,
    closingNote: u(item.closingNote),
    note: u(item.note),
    nextCheckin: mapNextCheckin(item.nextCheckin),
    loyaltyTier:
      item.loyaltyTier === "bronze" || item.loyaltyTier === "silver" || item.loyaltyTier === "gold"
        ? item.loyaltyTier
        : "new",
    totalBookings: 0,
    lateCheckoutHours: item.lateCheckoutHours ?? 0,
    createdAt: item.createdAt,
    createdByStaffId: item.createdBy?.id ?? null,
    createdByStaffName: item.createdBy?.name ?? null,
    updatedAt: item.updatedAt,
    updatedByStaffId: null,
    updatedByStaffName: null,
    modNo: item.version,
  };
}

export function toDailyRosterResponse(core: CoreDailyRosterResponse): DailyRosterResponse {
  const checkins = (core.checkins || []).map(toDailyRosterItem);
  const checkouts = (core.checkouts || []).map(toDailyRosterItem);
  const housekeepingTasks = (core.housekeepingTasks ?? []).map((t) => ({
    refId: t.refId,
    kind: t.kind,
    roomId: t.roomId,
    roomName: t.roomName || t.roomId,
    roomNumber: t.roomNumber || "",
    roomClass: t.roomClass,
    guestName: t.guestName,
    bookingType: t.bookingType,
    checkoutAt: t.checkoutAt,
    turnoverStartAt: t.turnoverStartAt,
    turnoverEndAt: t.turnoverEndAt,
    lateCheckoutHours: t.lateCheckoutHours ?? 0,
    note: u(t.note),
    closingNote: u(t.closingNote),
    nextCheckin: mapNextCheckin(t.nextCheckin) ?? null,
    urgent: t.urgent,
  }));
  return {
    date: core.date,
    summary: {
      totalCheckins: core.summary?.totalCheckins ?? checkins.length,
      totalCheckouts: core.summary?.totalCheckouts ?? checkouts.length,
      hourlyCount: core.summary?.hourlyCount ?? 0,
      overnightCount: core.summary?.overnightCount ?? 0,
      dayuseCount: core.summary?.dayuseCount ?? 0,
      customCount: core.summary?.customCount ?? 0,
      doorCodeMissingCount: checkins.filter((c) => c.status !== "pending" && !c.doorCode).length,
      pendingCheckinsCount: checkins.filter((c) => c.status === "pending").length,
      guideUnsentCount: checkins.filter((c) => c.status === "confirmed").length,
      hkDoneCount: 0,
      hkUrgentCount: housekeepingTasks.filter((t) => t.urgent).length,
    },
    checkins,
    checkouts,
    blocks: (core.blocks ?? []).map((b) => ({ ...toGanttBlock(b), roomName: b.roomName })),
    housekeepingTasks,
  };
}

// ───────────────────────── Promotions Suite (A-W5) ─────────────────────────

export interface CorePromotionDto {
  id: string;
  categoryId: string;
  categoryName: string | null;
  categoryCode: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  name: string;
  code: string | null;
  description: string | null;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  applicableRoomClasses: RoomClass[];
  /** RP-3: only these rooms; empty = every room of applicableRoomClasses */
  applicableRoomIds?: string[];
  applicableBookingTypes: BookingType[];
  applicableRatePlanCodes?: string[];
  applicableLoyaltyTiers?: string[];
  applicableDaysOfWeek?: number[];
  startDate: string | null;
  endDate: string | null;
  bookingWindowStart?: string | null;
  bookingWindowEnd?: string | null;
  minNights?: number;
  blackoutDates?: string[];
  isPublic?: boolean;
  isStackableWithHoliday?: boolean | number;
  /** PC-1 */
  campaignId?: string | null;
  campaignName?: string | null;
  campaignActive?: boolean;
  isStackable?: boolean;
  stackPriority?: number;
  exclusionRules?: { days: number[]; bookingTypes: BookingType[] }[];
  /** MKT-3a: non-VI display copy keyed by locale code */
  translations?: Record<string, { name?: string; description?: string | null }>;
  usageLimit: number | null;
  maxUsesPerGuest?: number | null;
  usedCount: number;
  isActive: boolean;
  archivedAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CoreCategoryDto {
  id: string;
  name: string;
  code: string;
  description: string | null;
  icon: string;
  badgeColor: string;
  sortOrder: number;
  isActive: boolean;
  version: number;
  promoCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CorePromotionEnvelope {
  promotion: CorePromotionDto;
}

export interface CoreCategoryEnvelope {
  category: CoreCategoryDto;
}

/**
 * RP-3: legacy `applicable_room_ids` / Core `applicableRoomIds` from a BFF body → Core value. An explicit [] is kept
 * (it clears the room limit); undefined means "not sent" so PATCH leaves Core's value alone.
 */
export function applicableRoomIdsFromBody(body: Record<string, unknown>): string[] | undefined {
  const raw = body.applicable_room_ids ?? body.applicableRoomIds;
  if (!Array.isArray(raw)) return undefined;
  return [...new Set(raw.filter((id): id is string => typeof id === "string" && id.length > 0))];
}

/**
 * PC-1: campaign / stacking / exclusion fields of a create or update body (snake or camel case). Only what was sent
 * is returned, so PATCH leaves Core's values alone.
 */
export function promotionExtrasFromBody(body: Record<string, any>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const pick = (a: string, b: string) => (body[a] !== undefined ? body[a] : body[b]);
  const campaign = pick("campaign_id", "campaignId");
  if (campaign !== undefined) out.campaignId = campaign ? String(campaign) : null;
  const stackable = pick("is_stackable", "isStackable");
  if (stackable !== undefined) out.isStackable = Boolean(stackable);
  const priority = pick("stack_priority", "stackPriority");
  if (priority !== undefined && priority !== null && priority !== "") out.stackPriority = Number(priority);
  const rules = pick("exclusion_rules", "exclusionRules");
  if (rules !== undefined) out.exclusionRules = Array.isArray(rules) ? rules.filter((r: any) => Array.isArray(r?.days) && r.days.length > 0) : [];
  if (body.translations !== undefined && body.translations !== null && typeof body.translations === "object" && !Array.isArray(body.translations)) {
    out.translations = body.translations;
  }
  return out;
}

export function toLegacyPromotion(p: CorePromotionDto): Promotion & { version: number } {
  return {
    id: p.id,
    category_id: p.categoryId,
    category_name: p.categoryName ?? undefined,
    category_code: p.categoryCode ?? undefined,
    category_icon: p.categoryIcon ?? undefined,
    category_color: (p.categoryColor as PromotionBadgeColor) ?? undefined,
    name: p.name,
    code: p.code ?? undefined,
    description: p.description ?? undefined,
    discount_type: p.discountType,
    discount_value: p.discountValue,
    max_discount_amount: p.maxDiscountAmount ?? undefined,
    min_order_amount: p.minOrderAmount,
    applicable_room_classes: p.applicableRoomClasses,
    applicable_room_ids: p.applicableRoomIds ?? [],
    applicable_booking_types: p.applicableBookingTypes,
    applicable_loyalty_tiers: (p.applicableLoyaltyTiers || []).map((t) => (t === "not_member" ? "new" : t)) as LoyaltyTier[],
    applicable_days_of_week: p.applicableDaysOfWeek ?? [0, 1, 2, 3, 4, 5, 6],
    start_date: p.startDate ?? null,
    end_date: p.endDate ?? null,
    booking_window_start: p.bookingWindowStart ?? null,
    booking_window_end: p.bookingWindowEnd ?? null,
    min_nights: p.minNights ?? 1,
    blackout_dates: p.blackoutDates ?? [],
    is_stackable_with_holiday: typeof p.isStackableWithHoliday === "boolean" ? (p.isStackableWithHoliday ? 1 : 0) : (p.isStackableWithHoliday ?? 1),
    is_public: p.isPublic ? 1 : 0,
    campaign_id: p.campaignId ?? null,
    campaign_name: p.campaignName ?? null,
    campaign_active: p.campaignActive ?? true,
    is_stackable: p.isStackable ? 1 : 0,
    stack_priority: p.stackPriority ?? 100,
    exclusion_rules: p.exclusionRules ?? [],
    translations: p.translations ?? {},
    usage_limit: p.usageLimit ?? null,
    max_uses_per_guest: p.maxUsesPerGuest ?? null,
    used_count: p.usedCount,
    is_active: p.isActive ? 1 : 0,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
    version: p.version,
  };
}

export function toLegacyCategory(c: CoreCategoryDto): PromotionCategory & { version: number } {
  return {
    id: c.id,
    name: c.name,
    code: c.code,
    description: c.description ?? undefined,
    icon: c.icon,
    badge_color: c.badgeColor as PromotionBadgeColor,
    sort_order: c.sortOrder,
    is_active: c.isActive ? 1 : 0,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
    promo_count: c.promoCount,
    version: c.version,
  };
}

// ───────────────────────── Phase 2.1: Availability Search & 15-Minute Room Holds ─────────────────────────

export interface CoreAvailabilityPriceDto {
  ratePlanCode: string;
  comboLabel: string;
  durationLabel: string;
  basePrice: number;
  holidaySurcharge: number;
  extraGuestFee: number;
  extraFee: number;
  subtotal: number;
  lines: Array<{ code: string; label: string; amount: number; quantity?: number; unitAmount?: number }>;
  cappingWarning: CappingWarning | null;
}

export interface CoreAvailabilityRoomItem {
  room: CoreRoom;
  available: boolean;
  reasons: Array<{ code: string; message: string }>;
  conflicts: Array<{
    conflictType: "direct" | "buffer_prior" | "buffer_next" | "room_block" | "room_hold";
    allocationType: "booking" | "block" | "hold";
    id: string;
    from: string;
    to: string;
    message: string;
  }>;
  price: CoreAvailabilityPriceDto | null;
}

export interface CoreAvailabilitySearchResponse {
  searchedAt: string;
  bookingsVersion: number;
  checkinAt: string;
  checkoutAt: string;
  rooms: CoreAvailabilityRoomItem[];
}

export interface CoreHoldCheckoutDraft {
  guest: {
    name: string;
    phoneRaw: string | null;
    phone: string | null;
    instagram: string | null;
    facebook: string | null;
    zalo: string | null;
  };
  promotionId: string | null;
  promotionCode: string | null;
  promotionName: string | null;
  promotionDiscount: number;
  loyaltyTier: string | null;
  subtotal: number;
  totalPrice: number;
  isDeposit: boolean;
  depositAmount: number;
  depositDueDate: string | null;
  paymentMethod: string;
  closingNote: string;
  note: string | null;
}

export interface CoreHoldDto {
  id: string;
  propertyId: string;
  roomId: string;
  roomName: string | null;
  roomNumber: string | null;
  roomClass: RoomClass;
  bookingType: BookingType;
  ratePlanCode: string;
  checkinAt: string;
  checkoutAt: string;
  occupiedUntil: string;
  earlyCheckinHours: number;
  lateCheckoutHours: number;
  numGuests: number;
  quotedBasePrice: number;
  quotedTotalPrice: number;
  payableAmount: number;
  paymentReference: string | null;
  status: "active" | "awaiting_payment" | "converted" | "cancelled" | "expired";
  expiresAt: string;
  expiresAtSec: number;
  remainingSeconds: number;
  convertedBookingId: string | null;
  checkoutDraft: CoreHoldCheckoutDraft | null;
  createdBy: CoreStaffRef | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CoreHoldEnvelope {
  hold: CoreHoldDto;
  replayed?: boolean;
}

