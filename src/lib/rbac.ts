/**
 * PTN-1 — the one place that says which role may do what (Role → Permission). Default-deny: a role gets only the
 * permissions listed here, and a new role (kế toán, buồng phòng, OTA…) is one line in ROLE_PERMISSIONS.
 *
 * Server: BFF routes call `getCurrentStaff()` (staff only — every legacy route is closed to other roles by
 * construction) or `requirePermission()` (src/lib/auth.ts). Client: `can()` hides what the role cannot use.
 */
export const ROLES = ["manager", "receptionist", "partner", "housekeeping"] as const;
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
  | "partner_commission.view"
  /** HK-1 hourly housekeeper portal: own cleaning shifts and monthly pay (read-only). */
  | "housekeeping.portal"
  /** HK-1 see who cleans a booking (drawer, Gantt). */
  | "housekeeping.view"
  /** HK-1 assign housekeepers, extra hours, hourly rate, pay report (owner). */
  | "housekeeping.manage"
  /** JRN-1 booking-journey lookup (/ops/journeys) — steps, errors, stuck reasons (owner). */
  | "journeys.view"
  /** PTN-3 "Nguồn bán": partner badge / card on bookings, Nguồn bán filter (owner 2026-12-13: quản lí only). */
  | "partner_sales.view"
  /** CI-2 door codes: create / change / delete any code, "Hiện ngay" (owner 2026-12-13: quản lí; lễ tân views + copies the link). */
  | "door_codes.manage"
  /** PTN-P9 edit a partner booking's agreed price / commission by hand (owner 2026-12-13: quản lí). */
  | "partner_money.edit";

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  manager: ["staff.app", "split_stay.search", "partner_requests.view", "partner_requests.decide", "partner_commission.view", "partner_sales.view", "housekeeping.view", "housekeeping.manage", "journeys.view", "door_codes.manage", "partner_money.edit"],
  // owner 2026-12-13 (prod release): the new partner / split-stay / journey features are for the quản lí (and partners
  // on their side) only; lễ tân keeps the pre-release screens + views door codes and sees who cleans a booking
  receptionist: ["staff.app", "housekeeping.view"],
  partner: ["partner.portal", "split_stay.search"],
  housekeeping: ["housekeeping.portal"],
};

export const ROLE_LABELS: Record<Role, string> = { manager: "Quản lý", receptionist: "Lễ tân", partner: "Đối tác", housekeeping: "Housekeeping" };

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function isStaffRole(value: unknown): boolean {
  return isRole(value) && STAFF_ROLES.includes(value);
}

export function can(role: unknown, permission: Permission): boolean {
  return isRole(role) && ROLE_PERMISSIONS[role].includes(permission);
}

/** Where a role lands after login (and where the staff shell sends a partner / housekeeper). */
export function homePathFor(role: unknown): string {
  if (can(role, "staff.app")) return "/dashboard";
  if (can(role, "partner.portal")) return "/partner/income"; // PTN-P: the portal is "Thu nhập" only; partners book on the landing
  if (can(role, "housekeeping.portal")) return "/housekeeping";
  return "/login";
}

/** Portal permissions of roles outside the staff app: their routes re-read the account on every call. */
export const PORTAL_PERMISSIONS: readonly Permission[] = ["partner.portal", "housekeeping.portal"];
