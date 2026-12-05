/** PTN-5 small display helpers for the staff partner-request screens (VN time, VND, Core error bodies). */
import { formatVn } from "@/lib/roomBlocks";

export const vnd = (n: number | null | undefined): string => `${Math.round(Number(n ?? 0)).toLocaleString("vi-VN")}đ`;

/** "14:30 05/12" in Vietnam time. */
export const vnShort = (iso: string | null | undefined): string => (iso ? formatVn(iso) : "—");

/** "14:30 05/12/2026" in Vietnam time. */
export const vnLong = (iso: string | null | undefined): string =>
  iso ? formatVn(iso, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

export const DECISION_VIA_LABEL: Record<string, string> = {
  admin: "trên web",
  telegram: "qua Telegram",
  partner: "bởi partner",
  system: "tự động",
};

export interface ApiFailure {
  status: number;
  code: string | null;
  message: string;
  details: unknown;
}

/** Read a BFF error body `{error, code, details}` (never throws). */
export async function readFailure(res: Response, fallback: string): Promise<ApiFailure> {
  let body: { error?: unknown; code?: unknown; details?: unknown } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    /* empty or non-JSON body */
  }
  return {
    status: res.status,
    code: typeof body.code === "string" ? body.code : null,
    message: typeof body.error === "string" && body.error ? body.error : fallback,
    details: body.details,
  };
}

/** 409 AVAILABILITY_CHANGED → the segment indexes that lost their room. */
export function conflictSegments(details: unknown): number[] {
  const segs = (details as { segments?: unknown } | null)?.segments;
  if (!Array.isArray(segs)) return [];
  return segs.map((s) => Number((s as { segmentIndex?: unknown })?.segmentIndex)).filter((n) => Number.isInteger(n) && n >= 0);
}

export const bookingLink = (id: string): string => `/bookings?search=${encodeURIComponent(id)}&autoOpen=true`;
