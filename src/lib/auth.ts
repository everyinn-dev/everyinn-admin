import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { Staff } from "@/types";
import { signStaffJwt, verifyStaffJwt, JWT_EXPIRATION_SECONDS } from "./jwt";
import { can, isRole, isStaffRole, type Permission, type Role } from "./rbac";
import { isHousekeepingEnabled, isPartnerPortalEnabled } from "./features";

export const SESSION_COOKIE_NAME = "everyinn_admin_session";
// 1 Day expiration standard
export const SESSION_DURATION_DAYS = 1;
export const SESSION_DURATION_SECONDS = JWT_EXPIRATION_SECONDS; // 86400s

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

/**
 * Creates a JWT-based session with 1-day expiration.
 * Updates last_login_at in D1 and returns a signed HS256 JWT.
 */
export async function createSession(
  db: D1Database,
  staff: number | { id: number; phone: string; full_name: string; role: Role }
): Promise<string> {
  let staffId: number;
  let staffPhone: string = "";
  let staffName: string = "";
  let staffRole: Role = "receptionist";

  if (typeof staff === "number") {
    staffId = staff;
    const user = await db
      .prepare("SELECT id, phone, full_name, role FROM staff WHERE id = ? LIMIT 1")
      .bind(staffId)
      .first<{ id: number; phone: string; full_name: string; role: Role }>();
    if (user && isRole(user.role)) {
      staffPhone = user.phone;
      staffName = user.full_name;
      staffRole = user.role;
    }
  } else {
    staffId = staff.id;
    staffPhone = staff.phone;
    staffName = staff.full_name;
    staffRole = staff.role;
  }

  // Update last_login_at in database
  await db
    .prepare("UPDATE staff SET last_login_at = datetime('now') WHERE id = ?")
    .bind(staffId)
    .run();

  // Issue 1-day JWT token via Web Crypto API (HS256)
  const token = await signStaffJwt(
    {
      sub: staffId,
      phone: staffPhone,
      fullName: staffName,
      role: staffRole,
    },
    SESSION_DURATION_SECONDS
  );

  return token;
}

export async function destroySession(db: D1Database, token: string): Promise<void> {
  try {
    // If it's a legacy UUID token, remove from staff_sessions table
    if (token && !token.includes(".")) {
      await db
        .prepare("DELETE FROM staff_sessions WHERE token = ?")
        .bind(token)
        .run();
    }
  } catch (err) {
    // Safe ignore error during cleanup
  }
}

/**
 * PTN-1: the currently authenticated STAFF member (manager / receptionist) — null for anyone else, partners included.
 * Every pre-existing BFF route starts with this call, so a new role is denied there by construction.
 */
export async function getCurrentStaff(db?: D1Database): Promise<Staff | null> {
  const principal = await getCurrentPrincipal(db);
  return principal && isStaffRole(principal.role) ? principal : null;
}

/**
 * Whoever is logged in (staff or partner), from the JWT.
 * Priority 1: Fast-path via Web Crypto API verification (HS256) -> ZERO D1 QUERIES & <0.1ms latency!
 * Priority 2: Fallback to D1 staff_sessions table for backwards compatibility with active legacy sessions.
 */
export async function getCurrentPrincipal(db?: D1Database): Promise<Staff | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    // 1. Fast-path: Verify JWT via Web Crypto API (HS256) - Zero D1 reads!
    const payload = await verifyStaffJwt(token);
    if (payload) {
      if (!isRole(payload.role)) return null; // unknown role: default-deny
      return {
        id: payload.sub,
        phone: payload.phone,
        full_name: payload.fullName,
        role: payload.role,
        is_active: 1,
        created_at: new Date((payload.iat || 0) * 1000).toISOString(),
      };
    }

    // 2. Fallback: Legacy UUID session lookup in D1
    if (db && !token.includes(".")) {
      const row = await db
        .prepare(
          `SELECT s.id, s.phone, s.full_name, s.role, s.is_active, s.created_at, ss.expires_at
           FROM staff_sessions ss
           JOIN staff s ON s.id = ss.staff_id
           WHERE ss.token = ? AND ss.expires_at > datetime('now') AND s.is_active = 1
           LIMIT 1`
        )
        .bind(token)
        .first<{
          id: number;
          phone: string;
          full_name: string;
          role: Role;
          is_active: number;
          created_at: string;
          expires_at: string;
        }>();

      if (row && isRole(row.role)) {
        return {
          id: row.id,
          phone: row.phone,
          full_name: row.full_name,
          role: row.role,
          is_active: row.is_active,
          created_at: row.created_at,
        };
      }
    }

    return null;
  } catch (err) {
    console.error("Error in getCurrentStaff:", err);
    return null;
  }
}

export type PermissionResult = { ok: true; principal: Staff } | { ok: false; response: Response };

/**
 * PTN-1 gate for routes opened to roles other than staff (the partner portal, partner-request review…).
 * `fresh` re-reads the account by primary key so deactivating a partner or changing its role takes effect at once
 * (the JWT alone would stay valid for up to 24 h). The partner portal is also behind PARTNER_PORTAL_ENABLED.
 */
export async function requirePermission(permission: Permission, opts: { db?: D1Database; fresh?: boolean } = {}): Promise<PermissionResult> {
  const deny = (status: number, error: string, code: string): PermissionResult => ({ ok: false, response: Response.json({ error, code }, { status }) });
  const principal = await getCurrentPrincipal(opts.db);
  if (!principal) return deny(401, "Unauthorized", "UNAUTHENTICATED");
  if (permission === "partner.portal" && !(await isPartnerPortalEnabled())) return deny(404, "Cổng đối tác chưa được mở.", "PARTNER_PORTAL_DISABLED");
  if (permission.startsWith("housekeeping.") && !(await isHousekeepingEnabled())) return deny(404, "Chức năng housekeeping chưa được mở.", "HOUSEKEEPING_DISABLED");
  let current = principal;
  if (opts.fresh && opts.db) {
    const row = await opts.db
      .prepare("SELECT id, phone, full_name, role, is_active FROM staff WHERE id = ? LIMIT 1")
      .bind(principal.id)
      .first<{ id: number; phone: string; full_name: string; role: string; is_active: number }>();
    if (!row || row.is_active !== 1 || !isRole(row.role)) return deny(401, "Tài khoản đã bị khoá hoặc không còn tồn tại.", "ACCOUNT_DISABLED");
    current = { ...principal, phone: row.phone, full_name: row.full_name, role: row.role };
  }
  if (!can(current.role, permission)) return deny(403, "Tài khoản của bạn không có quyền dùng chức năng này.", "FORBIDDEN_ROLE");
  return { ok: true, principal: current };
}
