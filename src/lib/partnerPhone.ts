/**
 * PTN-L partner login key = `staff.phone`. Pure helper (Node-tested) shared by the login (src/lib/partnerSecurity.ts)
 * and `scripts/upsert-staff.mjs` (mirror). PTN-P removed the landing's `POST /api/partner/phone-check`.
 *
 * Never log a raw phone here or in callers — `maskPii` (cores.ts) if anything must be logged.
 */

/**
 * Vietnamese phone → the stored form "0xxxxxxxxx" (10 digits): spaces / dots / dashes / brackets dropped, the country
 * code in any form ("+84", "84", "0084", and "+84 0…" with the stray trunk 0) → 0, a 9-digit number gets its 0 back.
 *   "+84 90 123 4567" → "0901234567" · "+84 0901 234 567" → "0901234567" · "0084901234567" → "0901234567"
 */
export function normalizeVnPhone(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!text || text.length > 32 || /[a-z]/i.test(text)) return null;
  let d = text.replace(/\D/g, "");
  if (text.startsWith("+") || d.startsWith("00")) d = d.replace(/^00/, "");
  if (d.startsWith("84") && d.length >= 11) d = d.slice(2);
  if (!d.startsWith("0")) d = `0${d}`;
  d = d.replace(/^0+/, "0");
  return /^0[1-9]\d{8,9}$/.test(d) ? d : null;
}
