/**
 * When the "Cần Thu Cọc Phần Còn Lại Hôm Nay" popup shows (pure, Node-tested).
 * A snooze (15′ / 1h, or "Đóng Nhắc Nhở" = 15′) is stored in localStorage per staff member together with the
 * booking ids that were on screen, so it survives page navigations and reloads:
 *   - no reminders → hide;
 *   - no snooze, or the snooze has run out → show;
 *   - a reminder id that was not in the snoozed set (a new overdue booking) → show anyway;
 *   - otherwise stay hidden.
 */
export const DEPOSIT_SNOOZE_KEY_PREFIX = "deposit_reminder_snooze:";
/** Pre-fix global key; ignored now, removed on the next snooze. */
export const LEGACY_DEPOSIT_SNOOZE_KEY = "deposit_reminder_snoozed_until";
export const DEPOSIT_SNOOZE_ID_CAP = 200;

export interface DepositSnooze {
  until: number;
  ids: string[];
}

export function depositSnoozeKey(staffId: string | number | null | undefined): string {
  const id = staffId === null || staffId === undefined || staffId === "" ? "anon" : String(staffId);
  return DEPOSIT_SNOOZE_KEY_PREFIX + id;
}

export function makeDepositSnooze(ids: readonly string[], minutes: number, now: number): DepositSnooze {
  return { until: now + minutes * 60_000, ids: [...new Set(ids)].slice(-DEPOSIT_SNOOZE_ID_CAP) };
}

/** localStorage value → snooze (anything malformed = no snooze). */
export function parseDepositSnooze(raw: string | null): DepositSnooze | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { until?: unknown; ids?: unknown };
    if (!v || typeof v.until !== "number" || !Number.isFinite(v.until) || !Array.isArray(v.ids)) return null;
    return { until: v.until, ids: v.ids.filter((x): x is string => typeof x === "string").slice(-DEPOSIT_SNOOZE_ID_CAP) };
  } catch {
    return null;
  }
}

export function shouldShowDepositReminder(input: { ids: readonly string[]; snooze: DepositSnooze | null; now: number }): boolean {
  const { ids, snooze, now } = input;
  if (ids.length === 0) return false;
  if (!snooze || now >= snooze.until) return true;
  const snoozed = new Set(snooze.ids);
  return ids.some((id) => !snoozed.has(id));
}
