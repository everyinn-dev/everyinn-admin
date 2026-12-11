/**
 * PTN-P login & session security (admin-db 0004): per-phone failed-login counter, the `partner_auth_events` log,
 * `staff.session_epoch` (JWT `epoch`) and the fresh account check every partner-guarded route runs.
 *
 * - Never store or log a raw phone / IP: `hashIdentifier` = HMAC-SHA256(pepper = JWT_SECRET, "<kind>:<value>").
 * - Login answers the same generic error whether the account exists or not, and an unknown login still runs one
 *   bcrypt compare (DUMMY_BCRYPT_HASH, cost 10 like real hashes) so both paths take the same time.
 * - 10 failed logins per login phone per fixed 1-hour window → locked (429) until the window ends. The counter is
 *   keyed by the login, existing or not, so a lockout reveals nothing about which phones have accounts.
 * - Logging (counter + events) is best effort: a D1 error there never blocks a login (it is logged without PII).
 *
 * Pure (DB injected, Web Crypto) so node:test runs it on node:sqlite with the real migrations.
 */
import { normalizeVnPhone } from "./partnerPhone.ts";

export const LOGIN_FAIL_LIMIT = 10;
export const LOGIN_FAIL_WINDOW_SECONDS = 3600;
export const UA_MAX = 120;

/** bcrypt (cost 10) of a random string nobody knows — compared against when the login does not exist. */
export const DUMMY_BCRYPT_HASH = "$2b$10$FEG254KS76g2U9/PsMlZveMlsY9t9r8EI8pTsSVQ84UXPRAAkvIf6";

export const LOGIN_GENERIC_ERROR = "Số điện thoại hoặc mật khẩu không chính xác.";
export const LOGIN_LOCKED_ERROR = "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 1 giờ.";

export type AuthEvent = "login_ok" | "login_fail" | "login_locked" | "rate_limited" | "logout" | "epoch_bump";

/** The D1 surface used here (D1Database satisfies it; tests pass a node:sqlite adapter). */
export interface AuthStmt {
  bind(...values: unknown[]): AuthStmt;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<unknown>;
}
export interface AuthDb {
  prepare(sql: string): AuthStmt;
  batch(stmts: AuthStmt[]): Promise<unknown>;
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

export async function hashIdentifier(kind: "login" | "ip", value: string, pepper: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`ei-auth:${pepper}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${kind}:${value}`)));
}

/** The login as typed → the stored form: a phone normalized ("+84 90…" → "090…"), a login name lowercased. */
export function loginCandidates(raw: string): { clean: string; normalized: string | null } {
  const trimmed = raw.trim();
  const clean = /[a-z]/i.test(trimmed) ? trimmed.toLowerCase() : trimmed;
  const normalized = /[a-z]/i.test(clean) ? null : normalizeVnPhone(clean);
  return { clean, normalized };
}

export const shortUa = (ua: string | null | undefined): string | null => (ua ? ua.slice(0, UA_MAX) : null);

function logFailure(event: string, err: unknown): void {
  console.error(JSON.stringify({ worker: "everyinn-admin", event, error: String((err as Error)?.message ?? err).slice(0, 160) }));
}

export function authEventStmt(
  db: AuthDb,
  e: { event: AuthEvent; staffId?: number | null; phoneHash?: string | null; ipHash?: string | null; ua?: string | null },
): AuthStmt {
  return db
    .prepare("INSERT INTO partner_auth_events (event, staff_id, phone_hash, ip_hash, ua) VALUES (?, ?, ?, ?, ?)")
    .bind(e.event, e.staffId ?? null, e.phoneHash ?? null, e.ipHash ?? null, shortUa(e.ua));
}

export async function logAuthEvent(db: AuthDb, e: Parameters<typeof authEventStmt>[1]): Promise<void> {
  try {
    await authEventStmt(db, e).run();
  } catch (err) {
    logFailure("auth.event_log_failed", err);
  }
}

/** Failures recorded in the current window (0 when none / expired). PK lookup. */
export async function failedLogins(db: AuthDb, keyHash: string, nowSec: number): Promise<number> {
  try {
    const row = await db.prepare("SELECT window_start, count FROM login_counters WHERE key_hash = ? LIMIT 1").bind(keyHash).first<{ window_start: number; count: number }>();
    if (!row || row.window_start <= nowSec - LOGIN_FAIL_WINDOW_SECONDS) return 0;
    return row.count;
  } catch (err) {
    logFailure("auth.counter_read_failed", err);
    return 0;
  }
}

/** +1 failure (a new window once the old one is over); returns the count in the window. One upsert, PK. */
export async function recordLoginFailure(db: AuthDb, keyHash: string, nowSec: number): Promise<number> {
  try {
    const cutoff = nowSec - LOGIN_FAIL_WINDOW_SECONDS;
    const row = await db
      .prepare(
        `INSERT INTO login_counters (key_hash, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(key_hash) DO UPDATE SET
           count = CASE WHEN login_counters.window_start <= ? THEN 1 ELSE login_counters.count + 1 END,
           window_start = CASE WHEN login_counters.window_start <= ? THEN excluded.window_start ELSE login_counters.window_start END
         RETURNING count`,
      )
      .bind(keyHash, nowSec, cutoff, cutoff)
      .first<{ count: number }>();
    return row?.count ?? 1;
  } catch (err) {
    logFailure("auth.counter_write_failed", err);
    return 0;
  }
}

export async function clearLoginFailures(db: AuthDb, keyHash: string): Promise<void> {
  try {
    await db.prepare("DELETE FROM login_counters WHERE key_hash = ?").bind(keyHash).run();
  } catch (err) {
    logFailure("auth.counter_clear_failed", err);
  }
}

export interface LoginRow {
  id: number;
  phone: string;
  password_hash: string;
  full_name: string;
  role: string;
}

export interface LoginInput {
  db: AuthDb;
  login: string;
  password: string;
  ip: string | null;
  ua: string | null;
  /** JWT_SECRET */
  pepper: string;
  verify: (password: string, hash: string) => Promise<boolean>;
  nowSec?: number;
}

export type LoginResult =
  | { ok: true; staff: LoginRow; phoneHash: string; ipHash: string | null }
  | { ok: false; status: 401 | 429; error: string; code: "INVALID_CREDENTIALS" | "LOGIN_LOCKED" };

/**
 * Credentials check with lockout + auth events. Role / feature checks stay in the route (they run only after a
 * correct password, so they reveal nothing to someone guessing).
 */
export async function attemptLogin(input: LoginInput): Promise<LoginResult> {
  const { db } = input;
  const nowSec = input.nowSec ?? Math.floor(Date.now() / 1000);
  const { clean, normalized } = loginCandidates(input.login);
  const phoneHash = await hashIdentifier("login", normalized ?? clean, input.pepper);
  const ipHash = input.ip ? await hashIdentifier("ip", input.ip, input.pepper) : null;
  const ev = { phoneHash, ipHash, ua: input.ua };

  if ((await failedLogins(db, phoneHash, nowSec)) >= LOGIN_FAIL_LIMIT) {
    await input.verify(input.password, DUMMY_BCRYPT_HASH); // same time as any other answer
    await logAuthEvent(db, { event: "login_locked", ...ev });
    return { ok: false, status: 429, error: LOGIN_LOCKED_ERROR, code: "LOGIN_LOCKED" };
  }

  // UNIQUE(staff.phone) index; the normalized phone is tried only if the login as typed is not found
  const find = (login: string) =>
    db.prepare("SELECT id, phone, password_hash, full_name, role FROM staff WHERE phone = ? AND is_active = 1 LIMIT 1").bind(login).first<LoginRow>();
  let row = await find(clean);
  if (!row && normalized && normalized !== clean) row = await find(normalized);
  // older rows typed as +84… (before every role was normalized) still log in
  if (!row && normalized) row = await find(`+84${normalized.slice(1)}`);

  const valid = await input.verify(input.password, row?.password_hash ?? DUMMY_BCRYPT_HASH);
  if (!row || !valid) {
    const count = await recordLoginFailure(db, phoneHash, nowSec);
    await logAuthEvent(db, { event: count >= LOGIN_FAIL_LIMIT ? "login_locked" : "login_fail", staffId: row?.id ?? null, ...ev });
    return { ok: false, status: 401, error: LOGIN_GENERIC_ERROR, code: "INVALID_CREDENTIALS" };
  }

  await clearLoginFailures(db, phoneHash);
  await logAuthEvent(db, { event: "login_ok", staffId: row.id, ...ev });
  return { ok: true, staff: row, phoneHash, ipHash };
}

/** staff.session_epoch (0 when the row is gone). */
export async function readSessionEpoch(db: AuthDb, staffId: number): Promise<number> {
  const row = await db.prepare("SELECT session_epoch FROM staff WHERE id = ? LIMIT 1").bind(staffId).first<{ session_epoch: number | null }>();
  return Number(row?.session_epoch ?? 0);
}

/**
 * Kill every JWT of this account: session_epoch + 1 and an `epoch_bump` event (+ an optional `logout` event), in one
 * batch (multi-table write).
 */
export async function bumpSessionEpoch(
  db: AuthDb,
  staffId: number,
  opts: { logout?: boolean; ipHash?: string | null; ua?: string | null } = {},
): Promise<void> {
  const stmts: AuthStmt[] = [db.prepare("UPDATE staff SET session_epoch = session_epoch + 1, updated_at = datetime('now') WHERE id = ?").bind(staffId)];
  if (opts.logout) stmts.push(authEventStmt(db, { event: "logout", staffId, ipHash: opts.ipHash, ua: opts.ua }));
  stmts.push(authEventStmt(db, { event: "epoch_bump", staffId, ipHash: opts.ipHash, ua: opts.ua }));
  await db.batch(stmts);
}

export interface FreshAccountRow {
  id: number;
  phone: string;
  full_name: string;
  role: string;
  is_active: number;
  session_epoch: number | null;
}

export type FreshCheck = { ok: true; row: FreshAccountRow } | { ok: false; code: "ACCOUNT_DISABLED" | "SESSION_REVOKED" };

/**
 * The fresh account check behind every portal (partner) route: the row still exists, is active, and its
 * session_epoch equals the JWT's `epoch` (a JWT without `epoch` counts as 0, the column default).
 */
export async function checkFreshAccount(db: AuthDb, staffId: number, jwtEpoch: number | undefined): Promise<FreshCheck> {
  const row = await db
    .prepare("SELECT id, phone, full_name, role, is_active, session_epoch FROM staff WHERE id = ? LIMIT 1")
    .bind(staffId)
    .first<FreshAccountRow>();
  if (!row || row.is_active !== 1) return { ok: false, code: "ACCOUNT_DISABLED" };
  if (Number(row.session_epoch ?? 0) !== Number(jwtEpoch ?? 0)) return { ok: false, code: "SESSION_REVOKED" };
  return { ok: true, row };
}

/** Client IP for the ip_hash: Cloudflare's header, else the landing's forwarded one. */
export function clientIpOf(headers: { get(name: string): string | null }): string | null {
  return headers.get("cf-connecting-ip") || headers.get("x-ei-client-ip") || null;
}
