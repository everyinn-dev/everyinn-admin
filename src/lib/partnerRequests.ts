/**
 * PTN-3/5 shared client model of a partner booking request ("Yêu cầu đặt phòng") — the Booking Core DTO as the
 * BFF relays it, plus the Vietnamese labels / tones used by the partner portal and the staff review screens.
 * Pure (no React) so Node tests cover it.
 */
export type RequestStatus = "pending" | "reviewing" | "approved" | "rejected" | "cancelled" | "expired";
export type CommissionStatus = "provisional" | "earned" | "void";

export interface PartnerAmounts {
  listPrice: number;
  serviceFeeBps: number;
  serviceFee: number;
  guestTotal: number;
  commissionBps: number;
  commission: number;
}

export interface RequestRoom {
  id: string;
  name: string;
  roomNumber?: string;
  roomClass: string;
  propertyId?: string;
}

export interface RequestSegment {
  index: number;
  room: RequestRoom;
  checkinAt: string;
  checkoutAt: string;
  nights: number;
  price: { subtotal: number; earlyCheckinHours?: number; lateCheckoutHours?: number; nightly: { date: string; price: number }[] };
  partnerPricing?: PartnerAmounts;
}

export interface RequestBooking {
  id: string;
  roomId: string;
  roomName: string | null;
  roomNumber: string | null;
  roomClass: string;
  checkinAt: string;
  checkoutAt: string;
  status: string;
  totalPrice: number;
  segmentIndex: number;
  commission: number;
  commissionStatus: CommissionStatus;
}

export interface RequestHold {
  holdIds: string[];
  holdUntil: string | null;
  active: boolean;
}

export interface SegmentProblem {
  segmentIndex: number;
  roomId: string;
  code: string;
  message: string;
}

export interface BookingRequest {
  id: string;
  ref: string;
  channel: string;
  propertyId: string;
  partner: { id: number; name: string | null };
  status: RequestStatus;
  isOpen: boolean;
  bookingType: "hourly" | "overnight" | "dayuse";
  checkinAt: string;
  checkoutAt: string;
  numGuests: number;
  earlyCheckinHours: number | null;
  lateCheckoutHours: number | null;
  isSplit: boolean;
  segments: RequestSegment[];
  guest: { name: string; phone: string | null; instagram: string | null; facebook: string | null; zalo: string | null };
  note: string | null;
  pricing: PartnerAmounts;
  original: {
    bookingType: string;
    checkinAt: string;
    checkoutAt: string;
    numGuests: number;
    segments: { roomId: string; checkinAt: string; checkoutAt: string }[];
    guest: { name: string; phone: string | null; instagram: string | null; facebook: string | null; zalo: string | null };
    note: string | null;
    listTotal: number;
    guestTotal: number;
    commission: number;
  } | null;
  edited: boolean;
  review: { by: { id: number; name: string | null } | null; at: string | null };
  decision: {
    via: "admin" | "telegram" | "partner" | "system" | null;
    by: { id: number; name: string | null } | null;
    at: string;
    rejectCode: string | null;
    rejectLabel: string | null;
    rejectReason: string | null;
  } | null;
  bookingIds: string[];
  bookings?: RequestBooking[];
  commissionSummary?: { provisional: number; earned: number; void: number; status: CommissionStatus | null };
  expiresAt: string;
  /** PTN-L: rooms Core holds for an open request (null / absent = no hold; older Cores omit the field) */
  hold?: RequestHold | null;
  /** JRN-1: journey linked to the request (older Cores omit the field) */
  journeyId?: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface BookingRequestEnvelope {
  request: BookingRequest;
  replayed?: boolean;
  /** staff, open requests: live availability of every segment (empty = all rooms still free) */
  availability?: SegmentProblem[];
}

export interface BookingRequestList {
  requests: BookingRequest[];
  nextCursor: { before?: string } | null;
  counts: { pending: number; reviewing: number; open: number };
}

/** Partner-facing wording (mirrors the guest web booking: chờ duyệt → đang xử lý → thành công). */
export const PARTNER_STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "Đã gửi — chờ chủ nhà duyệt",
  reviewing: "Chủ nhà đang xử lý",
  approved: "Tạo đơn thành công",
  rejected: "Bị từ chối",
  cancelled: "Bạn đã huỷ",
  expired: "Hết hạn",
};

/** Staff-facing wording. */
export const STAFF_STATUS_LABEL: Record<RequestStatus, string> = {
  pending: "Chờ duyệt",
  reviewing: "Đang xử lý",
  approved: "Đã tạo đơn",
  rejected: "Đã từ chối",
  cancelled: "Partner đã huỷ",
  expired: "Hết hạn",
};

/** Tailwind tones (light theme: emerald ok, amber waiting, rose error, slate closed, sky in progress). */
export const STATUS_TONE: Record<RequestStatus, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  reviewing: "bg-sky-50 text-sky-700 border-sky-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-slate-100 text-slate-600 border-slate-200",
  expired: "bg-slate-100 text-slate-600 border-slate-200",
};

export const COMMISSION_STATUS_LABEL: Record<CommissionStatus, string> = {
  provisional: "Tạm tính",
  earned: "Đủ điều kiện",
  void: "Không tính",
};

export const COMMISSION_STATUS_TONE: Record<CommissionStatus, string> = {
  provisional: "text-amber-700",
  earned: "text-emerald-700",
  void: "text-slate-400 line-through",
};

export const REJECT_OPTIONS: { code: "no_room" | "price_time" | "guest_unconfirmed" | "other"; label: string }[] = [
  { code: "no_room", label: "Hết phòng / phòng không phù hợp" },
  { code: "price_time", label: "Giá hoặc thời gian không phù hợp" },
  { code: "guest_unconfirmed", label: "Chưa xác nhận được với khách" },
  { code: "other", label: "Lý do khác" },
];

export const BOOKING_TYPE_LABEL: Record<string, string> = { hourly: "Theo Giờ", overnight: "Qua Đêm", dayuse: "Theo Ngày" };

/** "5%" / "10%" from basis points. */
export function formatBps(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

/** What the owner changed vs what the partner sent — shown to both sides ("phần chủ đã sửa"). */
export function editsSummary(r: Pick<BookingRequest, "edited" | "original" | "segments" | "numGuests" | "guest" | "pricing" | "note">): string[] {
  const o = r.original;
  if (!r.edited || !o) return [];
  const out: string[] = [];
  const now = r.segments.map((s) => `${s.room.id}|${s.checkinAt}|${s.checkoutAt}`).join(",");
  const was = o.segments.map((s) => `${s.roomId}|${s.checkinAt}|${s.checkoutAt}`).join(",");
  if (now !== was) out.push("Phòng / giờ lưu trú");
  if (o.numGuests !== r.numGuests) out.push(`Số khách ${o.numGuests} → ${r.numGuests}`);
  if (o.guest.name !== r.guest.name || (o.guest.phone ?? null) !== (r.guest.phone ?? null)) out.push("Thông tin khách");
  if ((o.note ?? null) !== (r.note ?? null)) out.push("Ghi chú");
  if (o.guestTotal !== r.pricing.guestTotal) out.push(`Khách trả ${o.guestTotal.toLocaleString("vi-VN")}đ → ${r.pricing.guestTotal.toLocaleString("vi-VN")}đ`);
  return out;
}

/** Bucket for the tabs: open (chờ / đang xử lý), created (đã tạo đơn), closed (từ chối / huỷ / hết hạn). */
export function requestBucket(status: RequestStatus): "open" | "created" | "closed" {
  if (status === "pending" || status === "reviewing") return "open";
  return status === "approved" ? "created" : "closed";
}

/** PTN-L partner pricing: the "Phí dịch vụ hệ thống" line only when there is a fee (new requests have 0). */
export function hasServiceFee(amounts: Pick<PartnerAmounts, "serviceFee"> | null | undefined): boolean {
  return Number(amounts?.serviceFee ?? 0) > 0;
}

const VN_OFFSET_MS = 7 * 3600 * 1000;
const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * PTN-L hold state of a request: "🔒 Đang giữ phòng tới HH:MM" (VN time; "HH:MM dd/MM" when not today) while active,
 * "Đã thả giữ phòng" once released, null when the request has no hold.
 */
export function holdStateLabel(hold: RequestHold | null | undefined, nowMs: number = Date.now()): { active: boolean; text: string } | null {
  if (!hold) return null;
  if (!hold.active) return { active: false, text: "Đã thả giữ phòng" };
  const until = hold.holdUntil ? Date.parse(hold.holdUntil) : NaN;
  if (!Number.isFinite(until)) return { active: true, text: "🔒 Đang giữ phòng" };
  const u = new Date(until + VN_OFFSET_MS);
  const n = new Date(nowMs + VN_OFFSET_MS);
  const hhmm = `${pad2(u.getUTCHours())}:${pad2(u.getUTCMinutes())}`;
  const sameDay = u.toISOString().slice(0, 10) === n.toISOString().slice(0, 10);
  return { active: true, text: `🔒 Đang giữ phòng tới ${hhmm}${sameDay ? "" : ` ${pad2(u.getUTCDate())}/${pad2(u.getUTCMonth() + 1)}`}` };
}
