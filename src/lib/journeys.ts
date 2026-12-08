/**
 * JRN-1 booking-journey lookup ("Tra cứu hành trình đặt phòng"): pure helpers shared by the BFF routes
 * (`/api/journeys/**`), the manager screens (`/ops/journeys/**`) and the Node tests.
 *
 * Booking Core owns journeys (contract: `GET /internal/v1/journeys`, `GET /internal/v1/journeys/{journeyId}`);
 * these helpers only validate what the BFF forwards, label what the UI shows and build the trace pack text.
 * Phone numbers never go beyond the last 4 digits (Core stores only those).
 */

// ── Contract shapes (booking-core.openapi.json → Journey, JourneyListItem, JourneyStep) ──────────────────
export const JOURNEY_CHANNELS = ["web", "partner", "admin", "ai_chat", "telegram"] as const;
export const JOURNEY_STATUSES = ["open", "succeeded", "cancelled", "expired", "failed"] as const;
export const STUCK_REASONS = ["payment_claimed_unconfirmed", "paid_no_booking", "repeated_errors", "orphan_open"] as const;
export const STEP_SERVICES = ["landing", "admin", "agent", "core", "telegram", "bank"] as const;

export type JourneyChannel = (typeof JOURNEY_CHANNELS)[number];
export type JourneyStatus = (typeof JOURNEY_STATUSES)[number];
export type StuckReason = (typeof STUCK_REASONS)[number];
export type StepService = (typeof STEP_SERVICES)[number];

export interface JourneyActor {
  type: string | null;
  id: string | null;
  name: string | null;
}

export interface Journey {
  id: string;
  channel: JourneyChannel;
  status: JourneyStatus;
  stage: string | null;
  stageLabel: string | null;
  outcomeCode: string | null;
  outcomeNote: string | null;
  startedBy: JourneyActor;
  partnerId: number | null;
  propertyId: string | null;
  roomId: string | null;
  bookingType: string | null;
  checkinAt: string | null;
  checkoutAt: string | null;
  bookingCode: string | null;
  requestRef: string | null;
  paymentRef: string | null;
  phoneLast4: string | null;
  stepCount: number;
  errorCount: number;
  lastErrorCode: string | null;
  lastStepAt: string;
  alertState: "none" | "due" | "sent";
  alertReasons: StuckReason[];
  alertedAt: string | null;
  startedAt: string;
  endedAt: string | null;
  version: number;
  updatedAt: string;
}

export interface JourneyListItem extends Journey {
  /** filled only with ?stuck=1, else null */
  stuckReasons: StuckReason[] | null;
}

export interface JourneyStep {
  id: number;
  seq: number;
  at: string;
  service: StepService;
  step: string;
  label: string;
  status: "ok" | "error" | "info";
  actor: JourneyActor;
  requestId: string | null;
  clientStepId: string | null;
  durationMs: number | null;
  httpStatus: number | null;
  errorCode: string | null;
  message: string | null;
  payload: Record<string, unknown> | null;
}

export type JourneyLinkType = "hold" | "booking" | "booking_request" | "session" | "payment_intent" | "telegram_card";

export interface JourneyLink {
  entityType: JourneyLinkType;
  entityId: string;
  createdAt: string;
}

export interface JourneyDetail {
  journey: Journey;
  steps: JourneyStep[];
  links: JourneyLink[];
  stuckReasons: StuckReason[];
}

export interface JourneyListResponse {
  journeys: JourneyListItem[];
  nextCursor: string | null;
}

// ── Labels and badge tones (light theme) ────────────────────────────────────────────────────────────────
export const CHANNEL_LABEL: Record<JourneyChannel, string> = {
  web: "🌐 Web",
  partner: "🤝 Đối tác",
  admin: "🛎 Admin",
  ai_chat: "🤖 Lễ tân AI",
  telegram: "✈️ Telegram",
};

/** Same tones as the existing chips: web = sky (drawer "Khách tự đặt web"), partner = indigo (PartnerBadge). */
export const CHANNEL_TONE: Record<JourneyChannel, string> = {
  web: "border-sky-200 bg-sky-50 text-sky-800",
  partner: "border-indigo-200 bg-indigo-50 text-indigo-700",
  admin: "border-slate-200 bg-slate-100 text-slate-700",
  ai_chat: "border-emerald-200 bg-emerald-50 text-emerald-800",
  telegram: "border-cyan-200 bg-cyan-50 text-cyan-800",
};

export const STATUS_LABEL: Record<JourneyStatus, string> = {
  open: "Đang mở",
  succeeded: "Thành công",
  cancelled: "Đã huỷ",
  expired: "Hết hạn",
  failed: "Thất bại",
};

export const STATUS_TONE: Record<JourneyStatus, string> = {
  open: "border-amber-200 bg-amber-50 text-amber-800",
  succeeded: "border-emerald-200 bg-emerald-50 text-emerald-800",
  cancelled: "border-slate-200 bg-slate-100 text-slate-600",
  expired: "border-slate-200 bg-slate-100 text-slate-600",
  failed: "border-rose-200 bg-rose-50 text-rose-700",
};

export const STUCK_REASON_LABEL: Record<StuckReason, string> = {
  payment_claimed_unconfirmed: "Khách báo đã chuyển khoản > 15 phút nhưng chưa xác nhận đơn",
  paid_no_booking: "Đã nhận tiền > 5 phút nhưng chưa tạo đơn",
  repeated_errors: "Lỗi lặp lại (≥ 3 lỗi trong 10 phút)",
  orphan_open: "Bỏ dở > 2 giờ (không còn giữ phòng / yêu cầu đang mở)",
};

export const STUCK_REASON_SHORT: Record<StuckReason, string> = {
  payment_claimed_unconfirmed: "Báo CK chưa xác nhận",
  paid_no_booking: "Đã nhận tiền, chưa có đơn",
  repeated_errors: "Lỗi lặp lại",
  orphan_open: "Bỏ dở",
};

export const SERVICE_LABEL: Record<StepService, string> = {
  landing: "Khách web",
  admin: "Admin",
  agent: "Lễ tân AI",
  core: "Booking Core",
  telegram: "Telegram",
  bank: "Ngân hàng",
};

export const SERVICE_ICON: Record<StepService, string> = {
  landing: "🌐",
  admin: "🛎",
  agent: "🤖",
  core: "⚙️",
  telegram: "✈️",
  bank: "🏦",
};

export const STEP_STATUS_LABEL: Record<JourneyStep["status"], string> = { ok: "OK", error: "Lỗi", info: "Thông tin" };

export const STEP_STATUS_TONE: Record<JourneyStep["status"], string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-700",
  error: "border-rose-200 bg-rose-50 text-rose-700",
  info: "border-slate-200 bg-slate-50 text-slate-600",
};

export const LINK_LABEL: Record<JourneyLinkType, string> = {
  hold: "Giữ phòng",
  booking: "Đơn đặt phòng",
  booking_request: "Yêu cầu đối tác",
  session: "Phiên đặt",
  payment_intent: "Thanh toán",
  telegram_card: "Thẻ Telegram",
};

export const BOOKING_TYPE_LABEL: Record<string, string> = { hourly: "Theo giờ", overnight: "Qua đêm", dayuse: "Trong ngày" };

/** Vietnamese explanation of common error codes; unknown codes fall back to the step message. */
export const ERROR_EXPLANATION: Record<string, string> = {
  AVAILABILITY_CHANGED: "Phòng vừa bị người khác đặt / giữ — khách cần chọn lại phòng hoặc giờ.",
  PRICE_CHANGED: "Giá đã thay đổi so với lúc khách xem — cần báo giá lại.",
  HOLD_EXPIRED: "Hết thời gian giữ phòng trước khi khách hoàn tất.",
  HOLD_MISMATCH: "Mã giữ phòng không khớp với đơn / khách đang đặt.",
  HOLD_NOT_FOUND: "Không tìm thấy phòng đang giữ (đã hết hạn hoặc đã nhả).",
  VERSION_CONFLICT: "Dữ liệu vừa được người khác thay đổi — thao tác cần làm lại trên dữ liệu mới.",
  PARTNER_HOLD_LIMIT: "Đối tác đã giữ quá số phòng cho phép cùng lúc.",
  RATE_LIMITED: "Thao tác quá nhanh / quá nhiều lần — hệ thống tạm chặn.",
  IDEMPOTENCY_CONFLICT: "Cùng một thao tác bị gửi lại với nội dung khác.",
  VALIDATION_FAILED: "Dữ liệu gửi lên không hợp lệ.",
  INVALID_STATE: "Trạng thái hiện tại không cho phép thao tác này.",
  PAST_CHECKOUT: "Giờ trả phòng đã qua.",
  PAYMENT_SHORT: "Khách chuyển thiếu tiền so với số cần thanh toán.",
  PAYMENT_NOT_FOUND: "Chưa thấy giao dịch chuyển khoản tương ứng.",
  REQUEST_EXPIRED: "Yêu cầu của đối tác đã quá hạn xử lý.",
  ROOM_BLOCKED: "Phòng đang bị khoá (bảo trì / ngừng bán).",
  CORE_UNAVAILABLE: "Không gọi được Booking Core (mạng / dịch vụ tạm lỗi).",
  TELEGRAM_FAILED: "Gửi tin Telegram không thành công.",
  FORBIDDEN_ROLE: "Tài khoản không có quyền làm thao tác này.",
};

export function explainError(code: string | null | undefined, message?: string | null): string | null {
  if (code && ERROR_EXPLANATION[code]) return ERROR_EXPLANATION[code];
  return message?.trim() || null;
}

// ── BFF validation ──────────────────────────────────────────────────────────────────────────────────────
export const JOURNEY_ID_RE = /^bj_[A-Za-z0-9]{10,40}$/;
export const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const CURSOR_RE = /^[A-Za-z0-9._:~=+/-]{1,200}$/;
export const Q_MAX = 80;
export const PHONE_RANGE_MAX_DAYS = 31;
const DAY_MS = 86_400_000;

export const isPhoneLast4 = (q: string): boolean => /^\d{4}$/.test(q.trim());

/** Days from `from` to `to`, both counted (2026-12-01..2026-12-01 = 1). */
export function rangeDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Today (YYYY-MM-DD) in business time (UTC+7). */
export function vnToday(now: number = Date.now()): string {
  return new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
}

// ── Screen filters (kept in the URL) ────────────────────────────────────────────────────────────────────
export interface JourneyFilters {
  q: string;
  status: JourneyStatus | "";
  channel: JourneyChannel | "";
  from: string;
  to: string;
  stuck: boolean;
  hasError: boolean;
}

export const DEFAULT_RANGE_DAYS = 7;

export function defaultFilters(today: string = vnToday()): JourneyFilters {
  return { q: "", status: "", channel: "", from: addDays(today, -(DEFAULT_RANGE_DAYS - 1)), to: today, stuck: false, hasError: false };
}

/** Read the screen state from the URL (bad values fall back to the defaults). */
export function filtersFromParams(p: URLSearchParams, today: string = vnToday()): JourneyFilters {
  const d = defaultFilters(today);
  const status = p.get("status") ?? "";
  const channel = p.get("channel") ?? "";
  const from = p.get("from") ?? "";
  const to = p.get("to") ?? "";
  return {
    q: (p.get("q") ?? "").trim().slice(0, Q_MAX),
    status: (JOURNEY_STATUSES as readonly string[]).includes(status) ? (status as JourneyStatus) : "",
    channel: (JOURNEY_CHANNELS as readonly string[]).includes(channel) ? (channel as JourneyChannel) : "",
    from: DATE_RE.test(from) ? from : d.from,
    to: DATE_RE.test(to) ? to : d.to,
    stuck: p.get("stuck") === "1",
    hasError: p.get("hasError") === "1",
  };
}

/**
 * A 4-digit search (phone last 4) is only allowed over ≤ 31 days: shrink `from` and say so.
 * Also swaps a reversed range. Returns the filters to use and a hint (null when nothing changed).
 */
export function normalizeFilters(f: JourneyFilters): { filters: JourneyFilters; hint: string | null } {
  let { from, to } = f;
  if (from > to) [from, to] = [to, from];
  let hint: string | null = null;
  if (isPhoneLast4(f.q)) {
    if (rangeDays(from, to) > PHONE_RANGE_MAX_DAYS) {
      from = addDays(to, -(PHONE_RANGE_MAX_DAYS - 1));
      hint = `Tìm theo 4 số cuối SĐT chỉ trong ${PHONE_RANGE_MAX_DAYS} ngày — đã thu hẹp từ ${formatDateVn(from)} đến ${formatDateVn(to)}.`;
    } else {
      hint = `Tìm theo 4 số cuối SĐT (tối đa ${PHONE_RANGE_MAX_DAYS} ngày).`;
    }
  }
  return { filters: { ...f, from, to }, hint };
}

/** Filters → query string (same keys for the page URL and GET /api/journeys). */
export function filtersToParams(f: JourneyFilters, cursor?: string | null): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.status) p.set("status", f.status);
  if (f.channel) p.set("channel", f.channel);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (f.stuck) p.set("stuck", "1");
  if (f.hasError) p.set("hasError", "1");
  if (cursor) p.set("cursor", cursor);
  return p;
}

// ── Formatting (VN time, UTC+7, independent of the browser zone) ────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, "0");
const vnParts = (iso: string) => {
  const d = new Date(Date.parse(iso) + 7 * 3_600_000);
  return { y: d.getUTCFullYear(), mo: pad(d.getUTCMonth() + 1), d: pad(d.getUTCDate()), h: pad(d.getUTCHours()), mi: pad(d.getUTCMinutes()), s: pad(d.getUTCSeconds()) };
};
const valid = (iso: string | null | undefined): iso is string => Boolean(iso) && Number.isFinite(Date.parse(iso as string));

/** "2026-12-08" → "08/12/2026" */
export function formatDateVn(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

/** "14:05:09" */
export const vnClock = (iso: string | null | undefined): string => {
  if (!valid(iso)) return "—";
  const p = vnParts(iso);
  return `${p.h}:${p.mi}:${p.s}`;
};

/** "08/12/2026" */
export const vnDay = (iso: string | null | undefined): string => {
  if (!valid(iso)) return "—";
  const p = vnParts(iso);
  return `${p.d}/${p.mo}/${p.y}`;
};

/** "14:05 08/12" */
export const vnShortStamp = (iso: string | null | undefined): string => {
  if (!valid(iso)) return "—";
  const p = vnParts(iso);
  return `${p.h}:${p.mi} ${p.d}/${p.mo}`;
};

/** "14:05:09 08/12/2026" */
export const vnFullStamp = (iso: string | null | undefined): string => (valid(iso) ? `${vnClock(iso)} ${vnDay(iso)}` : "—");

export function formatDuration(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return null;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  return `${Math.floor(ms / 60_000)} ph ${Math.round((ms % 60_000) / 1000)} s`;
}

/** "Phòng sig-201 · Qua đêm · 14:00 08/12 → 12:00 09/12" (parts that are known). */
export function staySummary(j: Pick<Journey, "roomId" | "bookingType" | "checkinAt" | "checkoutAt">): string | null {
  const parts: string[] = [];
  if (j.roomId) parts.push(`Phòng ${j.roomId}`);
  if (j.bookingType) parts.push(BOOKING_TYPE_LABEL[j.bookingType] ?? j.bookingType);
  if (valid(j.checkinAt)) parts.push(valid(j.checkoutAt) ? `${vnShortStamp(j.checkinAt)} → ${vnShortStamp(j.checkoutAt)}` : vnShortStamp(j.checkinAt));
  return parts.length ? parts.join(" · ") : null;
}

export function startedByLabel(a: JourneyActor): string {
  const kind: Record<string, string> = { staff: "Nhân viên", partner: "Đối tác", web_guest: "Khách web", agent: "Lễ tân AI", housekeeper: "Housekeeping", system: "Hệ thống" };
  const k = a.type ? (kind[a.type] ?? a.type) : "—";
  return a.name ? `${a.name} (${k})` : k;
}

// ── Deep links ──────────────────────────────────────────────────────────────────────────────────────────
export const journeyHref = (id: string): string => `/ops/journeys/${encodeURIComponent(id)}`;
/** The bookings list searches by id / code and opens the drawer when exactly one matches. */
export const bookingHref = (idOrCode: string): string => `/bookings?search=${encodeURIComponent(idOrCode)}&autoOpen=true`;
export const requestHref = (requestId: string): string => `/bookings?tab=partner&request=${encodeURIComponent(requestId)}`;

export function linkedIds(links: JourneyLink[], type: JourneyLinkType): string[] {
  return [...new Set(links.filter((l) => l.entityType === type).map((l) => l.entityId))];
}

// ── Trace pack (plain text for a developer / chat) ──────────────────────────────────────────────────────
/** Never carries more than the last 4 phone digits, nor messages / payloads (they may hold guest details). */
export function tracePackText(d: JourneyDetail): string {
  const j = d.journey;
  const lines = [
    `Hành trình ${j.id}`,
    `Kênh: ${j.channel} · Trạng thái: ${j.status}${j.stage ? ` · Bước cuối: ${j.stage}` : ""}${j.outcomeCode ? ` · Kết quả: ${j.outcomeCode}` : ""}`,
    `Bắt đầu: ${j.startedAt}${j.endedAt ? ` · Kết thúc: ${j.endedAt}` : ""}`,
  ];
  const codes = [
    j.bookingCode && `đơn ${j.bookingCode}`,
    j.requestRef && `yêu cầu ${j.requestRef}`,
    j.paymentRef && `CK ${j.paymentRef}`,
    j.roomId && `phòng ${j.roomId}`,
    j.phoneLast4 && `SĐT ****${j.phoneLast4}`,
  ].filter(Boolean);
  if (codes.length) lines.push(`Mã: ${codes.join(" · ")}`);
  for (const l of d.links) lines.push(`Liên kết: ${l.entityType}=${l.entityId}`);
  if (d.stuckReasons.length) lines.push(`Kẹt: ${d.stuckReasons.join(", ")}`);
  lines.push(`Bước (${d.steps.length}, lỗi ${j.errorCount}):`);
  for (const s of d.steps) {
    lines.push(
      [`#${s.seq}`, s.at, s.service, s.step, s.status, s.errorCode ?? "-", s.httpStatus ?? "-", s.durationMs !== null ? `${s.durationMs}ms` : "-", `req=${s.requestId ?? "-"}`].join(" | "),
    );
  }
  return lines.join("\n");
}
