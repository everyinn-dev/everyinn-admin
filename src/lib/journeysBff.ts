/**
 * JRN-1 BFF input validation for `/api/journeys/**` (server only: BffInputError → 400 in partnerRoutes.guarded).
 * Pure helpers and labels live in journeys.ts so client screens never import server modules.
 */
import { BffInputError } from "./partnerBff.ts";
import { CURSOR_RE, DATE_RE, JOURNEY_CHANNELS, JOURNEY_ID_RE, JOURNEY_STATUSES, PHONE_RANGE_MAX_DAYS, Q_MAX, isPhoneLast4, rangeDays } from "./journeys.ts";

export function journeyIdOf(raw: string | undefined | null): string {
  const id = String(raw ?? "").trim();
  if (!JOURNEY_ID_RE.test(id)) throw new BffInputError("Mã hành trình không hợp lệ.");
  return id;
}

/** GET /api/journeys query → Core query. Unknown params are dropped; bad known ones are a 400. */
export function journeyListQuery(p: URLSearchParams): Record<string, string | undefined> {
  const q = (p.get("q") ?? "").trim();
  if (q.length > Q_MAX) throw new BffInputError(`Từ khoá tối đa ${Q_MAX} ký tự.`);
  const status = p.get("status") || undefined;
  if (status && !(JOURNEY_STATUSES as readonly string[]).includes(status)) throw new BffInputError("Trạng thái không hợp lệ.");
  const channel = p.get("channel") || undefined;
  if (channel && !(JOURNEY_CHANNELS as readonly string[]).includes(channel)) throw new BffInputError("Kênh không hợp lệ.");
  const from = p.get("from") || undefined;
  const to = p.get("to") || undefined;
  if (from && !DATE_RE.test(from)) throw new BffInputError("Ngày bắt đầu không hợp lệ (YYYY-MM-DD).");
  if (to && !DATE_RE.test(to)) throw new BffInputError("Ngày kết thúc không hợp lệ (YYYY-MM-DD).");
  if (from && to && from > to) throw new BffInputError("Ngày bắt đầu phải trước ngày kết thúc.");
  if (isPhoneLast4(q) && from && to && rangeDays(from, to) > PHONE_RANGE_MAX_DAYS) {
    throw new BffInputError(`Tìm theo 4 số cuối SĐT chỉ trong tối đa ${PHONE_RANGE_MAX_DAYS} ngày.`);
  }
  const flag = (k: string): string | undefined => {
    const v = p.get(k);
    if (v === null || v === "" || v === "0") return undefined;
    if (v !== "1") throw new BffInputError(`Tham số ${k} không hợp lệ.`);
    return "1";
  };
  const cursor = p.get("cursor") || undefined;
  if (cursor && !CURSOR_RE.test(cursor)) throw new BffInputError("Con trỏ trang không hợp lệ.");
  return { q: q || undefined, status, channel, from, to, stuck: flag("stuck"), hasError: flag("hasError"), cursor };
}
