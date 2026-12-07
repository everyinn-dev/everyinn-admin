/**
 * PTN-L partner login key = `staff.phone`. Pure helpers (Node-tested) shared by the login route, the server-to-server
 * `POST /api/partner/phone-check` (landing → Admin over a Service Binding) and `scripts/upsert-staff.mjs` (mirror).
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

/** Constant-time string compare: both sides are SHA-256 hashed first, so neither length nor content leaks timing. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

/** The D1 surface the phone check needs (tests pass a fake). */
export interface PhoneLookupDb {
  prepare(sql: string): { bind(...values: unknown[]): { first<T = unknown>(): Promise<T | null> } };
}

export interface PhoneCheckInput {
  /** env PARTNER_INTERNAL_SECRET (unset → the route does not exist) */
  secret: string | null | undefined;
  /** request header `x-ei-internal` */
  header: string | null | undefined;
  /** PARTNER_PORTAL_ENABLED (read only once the header matched) */
  enabled: () => Promise<boolean> | boolean;
  /** request body, parsed only once the header matched */
  body: () => Promise<unknown> | unknown;
  /** D1, opened only once the header matched */
  db: () => Promise<PhoneLookupDb> | PhoneLookupDb;
}

export interface PhoneCheckResult {
  status: number;
  body: Record<string, unknown>;
}

const NOT_FOUND: PhoneCheckResult = { status: 404, body: { error: "Not Found", code: "NOT_FOUND" } };

/**
 * `POST /api/partner/phone-check` core: `{ phone }` → `{ partner }` (true only for an ACTIVE `partner` row).
 * Fails closed with a bare 404 when the secret is unset, the header is wrong/missing or the portal is off, so the
 * route is invisible to anyone without the shared secret. Lookup by the UNIQUE `staff.phone` index.
 */
export async function phoneCheck(input: PhoneCheckInput): Promise<PhoneCheckResult> {
  const secret = (input.secret ?? "").trim();
  if (!secret) return NOT_FOUND;
  if (!(await safeEqual(String(input.header ?? ""), secret))) return NOT_FOUND;
  if (!(await input.enabled())) return NOT_FOUND;
  const body = await input.body();
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>).phone : undefined;
  const phone = normalizeVnPhone(raw);
  if (!phone) return { status: 400, body: { error: "Số điện thoại không hợp lệ.", code: "VALIDATION_FAILED" } };
  const db = await input.db();
  const row = await db.prepare("SELECT role, is_active FROM staff WHERE phone = ? LIMIT 1").bind(phone).first<{ role: string; is_active: number }>();
  return { status: 200, body: { partner: Boolean(row && row.is_active === 1 && row.role === "partner") } };
}
