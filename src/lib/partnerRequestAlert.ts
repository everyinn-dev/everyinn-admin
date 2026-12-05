/**
 * PTN-5 when the manager popup "Yêu cầu từ partner" shows (pure, Node-tested):
 *   - an open request id the manager has not seen yet → show (a new request beats the snooze), or
 *   - the snooze (15′ / 1h) has run out and requests are still open → remind again.
 * Seen ids live in localStorage, capped so the list never grows without bound.
 */
export const SEEN_KEY = "partner_requests_seen_ids";
export const SNOOZE_KEY = "partner_requests_snoozed_until";
export const SEEN_CAP = 200;

export function shouldShowPartnerAlert(input: { openIds: readonly string[]; seenIds: readonly string[]; snoozedUntil: number | null; now: number }): boolean {
  const { openIds, seenIds, snoozedUntil, now } = input;
  if (openIds.length === 0) return false;
  const seen = new Set(seenIds);
  if (openIds.some((id) => !seen.has(id))) return true;
  return snoozedUntil !== null && now >= snoozedUntil;
}

/** Add ids to the seen list (newest last), keeping only the last SEEN_CAP. */
export function markSeen(seenIds: readonly string[], ids: readonly string[]): string[] {
  const fresh = ids.filter((id) => !seenIds.includes(id));
  return [...seenIds, ...fresh].slice(-SEEN_CAP);
}

/** localStorage value → seen ids (anything malformed = nothing seen). */
export function parseSeen(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-SEEN_CAP) : [];
  } catch {
    return [];
  }
}

export function parseSnooze(raw: string | null): number | null {
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) ? n : null;
}
