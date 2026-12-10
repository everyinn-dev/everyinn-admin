/**
 * PTN-L partner login key = `staff.phone`. Pure helper (Node-tested) shared by the login (src/lib/partnerSecurity.ts)
 * and `scripts/upsert-staff.mjs` (mirror). PTN-P removed the landing's `POST /api/partner/phone-check`.
 *
 * Never log a raw phone here or in callers — `maskPii` (cores.ts) if anything must be logged.
 */

/**
 * Vietnamese phone → the stored form: digits only, a leading country code 84 → 0, a 9-digit number without its
 * leading 0 gets it back. Returns null unless the result has 9–11 digits.
 *   "+84 90 123 4567" → "0901234567" · "84901234567" → "0901234567" · "901234567" → "0901234567"
 */
export function normalizeVnPhone(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!text || text.length > 32 || /[a-z]/i.test(text)) return null;
  let d = text.replace(/\D/g, "");
  if (/^84\d{9,10}$/.test(d)) d = `0${d.slice(2)}`;
  else if (/^[1-9]\d{8}$/.test(d)) d = `0${d}`;
  return /^\d{9,11}$/.test(d) ? d : null;
}
