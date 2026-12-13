/**
 * PTN-P9 (owner 2026-12-13) — the quản lí edits a partner booking's agreed price ("Giá chốt") and commission
 * ("Hoa hồng") by hand, absolute VND, with a reason. Pure helpers shared by the BFF route and the drawer card.
 * Booking Core is authoritative (0 ≤ commission ≤ agreed price, CAS on the booking version, audit).
 */
import { BffInputError } from "./partnerBff.ts";

export type PartnerMoneyKind = "agreed" | "commission";

export interface PartnerMoneyEdit {
  kind: PartnerMoneyKind;
  amount: number;
  reason: string;
  expectedVersion: number;
}

const MAX_VND = 1_000_000_000;

/** Validates the drawer's request body (BffInputError → 400). */
export function partnerMoneyBody(raw: Record<string, unknown>): PartnerMoneyEdit {
  const kind = raw.kind;
  if (kind !== "agreed" && kind !== "commission") throw new BffInputError("Loại sửa không hợp lệ.");
  const amount = raw.amount;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > MAX_VND) throw new BffInputError("Số tiền không hợp lệ.");
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
  if (!reason) throw new BffInputError("Vui lòng nhập lý do.");
  if (reason.length > 500) throw new BffInputError("Lý do tối đa 500 ký tự.");
  const expectedVersion = raw.expectedVersion;
  if (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion) || expectedVersion < 1) throw new BffInputError("Thiếu phiên bản đơn.");
  return { kind, amount, reason, expectedVersion };
}

/** The Core call for an edit: agreed price → PATCH /bookings/:id; commission → PATCH /bookings/:id/partner-commission. */
export function partnerMoneyCoreCall(bookingId: string, e: PartnerMoneyEdit): { path: string; body: Record<string, unknown> } {
  const id = encodeURIComponent(bookingId);
  return e.kind === "agreed"
    ? { path: `/internal/v1/bookings/${id}`, body: { agreedTotal: e.amount, reason: e.reason, expectedVersion: e.expectedVersion } }
    : { path: `/internal/v1/bookings/${id}/partner-commission`, body: { commission: e.amount, reason: e.reason, expectedVersion: e.expectedVersion } };
}

export interface PartnerMoneyHistoryItem {
  at: string;
  by: string | null;
  kind: PartnerMoneyKind;
  before: number;
  after: number;
  reason: string | null;
}

interface AuditLike {
  eventType: string;
  actor?: { name?: string | null } | null;
  payload?: Record<string, unknown> | null;
  createdAt: string;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Hand edits of the money, newest first, from the booking's audit events (Core keeps the last 50). */
export function partnerMoneyHistory(audit: readonly AuditLike[]): PartnerMoneyHistoryItem[] {
  const out: PartnerMoneyHistoryItem[] = [];
  for (const a of audit) {
    const p = a.payload ?? {};
    const reason = typeof p.reason === "string" ? p.reason : null;
    if (a.eventType === "BOOKING_PARTNER_COMMISSION_EDITED") {
      const before = num(p.commissionBefore);
      const after = num(p.commissionAfter);
      if (before !== null && after !== null) out.push({ at: a.createdAt, by: a.actor?.name ?? null, kind: "commission", before, after, reason });
    } else if (a.eventType === "BOOKING_UPDATED" && p.partnerAgreedTotal && typeof p.partnerAgreedTotal === "object") {
      const t = p.partnerAgreedTotal as Record<string, unknown>;
      const before = num(t.before);
      const after = num(t.after);
      if (before !== null && after !== null) out.push({ at: a.createdAt, by: a.actor?.name ?? null, kind: "agreed", before, after, reason });
    }
  }
  return out.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
}
