/**
 * PTN-1 — the one place that says which role may do what (Role → Permission). Default-deny: a role gets only the
 * permissions listed here, and a new role (kế toán, buồng phòng, OTA…) is one line in ROLE_PERMISSIONS.
 *
 * Server: BFF routes call `getCurrentStaff()` (staff only — every legacy route is closed to other roles by
 * construction) or `requirePermission()` (src/lib/auth.ts). Client: `can()` hides what the role cannot use.
 */
export const ROLES = ["manager", "receptionist", "partner"] as const;
export type Role = (typeof ROLES)[number];

/** Roles that use the staff Admin app (dashboard, bookings, finance…). */
export const STAFF_ROLES: readonly Role[] = ["manager", "receptionist"];

export type Permission =
  /** The staff Admin app (every pre-existing page and API). */
  | "staff.app"
  /** Partner portal: availability at list price + fee/commission, send booking requests, own requests & bookings. */
  | "partner.portal"
  /** Split-stay suggestions ("cho phép ghép phòng trong suốt kì nghỉ"). */
  | "split_stay.search"
  /** See partner booking requests (tab, drawer). */
  | "partner_requests.view"
  /** Edit / approve / reject partner booking requests (web + Telegram). */
  | "partner_requests.decide"
  /** Commission numbers (drawer card, finance block). */
  | "partner_commission.view";

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  manager: ["staff.app", "split_stay.search", "partner_requests.view", "partner_requests.decide", "partner_commission.view"],
  receptionist: ["staff.app", "split_stay.search", "partner_requests.view"],
  partner: ["partner.portal", "split_stay.search"],
};

export const ROLE_LABELS: Record<Role, string> = { manager: "Quản lý", receptionist: "Lễ tân", partner: "Đối tác" };

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function isStaffRole(value: unknown): boolean {
  return isRole(value) && STAFF_ROLES.includes(value);
}

export function can(role: unknown, permission: Permission): boolean {
  return isRole(role) && ROLE_PERMISSIONS[role].includes(permission);
}

/** Where a role lands after login (and where the staff shell sends a partner). */
export function homePathFor(role: unknown): string {
  return can(role, "staff.app") ? "/dashboard" : can(role, "partner.portal") ? "/partner" : "/login";
}
