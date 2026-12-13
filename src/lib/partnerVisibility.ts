/**
 * Owner 2026-12-13 (REL-2612): partner sales (who sold it, agreed price, commission) are for the quản lí only.
 * The UI hides them, and the BFF drops `partner` from every booking row it returns to other roles, so the
 * data is not in the response either. The `channel` stays (it drives no money and the bar colour needs it).
 * A redacted body has a different ETag (suffix `-r`) so a 304 never hands one role the other role's copy.
 */
import { can } from "./rbac.ts";

export function seesPartnerSales(role: unknown): boolean {
  return can(role, "partner_sales.view");
}

/** The row as this role may see it: `partner` → null without `partner_sales.view`. */
export function forViewer<T extends { partner?: unknown }>(row: T, role: unknown): T;
export function forViewer<T extends { partner?: unknown }>(row: T | null, role: unknown): T | null;
export function forViewer<T extends { partner?: unknown }>(row: T | null, role: unknown): T | null {
  if (!row || seesPartnerSales(role) || row.partner == null) return row;
  return { ...row, partner: null };
}

const SUFFIX = "-r";

/** ETag sent to the browser: the Core tag, marked when the body was redacted. */
export function viewerEtag(etag: string | null | undefined, role: unknown): string | null {
  if (!etag) return null;
  if (seesPartnerSales(role)) return etag;
  return etag.endsWith('"') ? `${etag.slice(0, -1)}${SUFFIX}"` : `${etag}${SUFFIX}`;
}

/** If-None-Match forwarded to Core: only a tag issued for this role's view (else null → a full 200). */
export function coreIfNoneMatch(header: string | null | undefined, role: unknown): string | null {
  if (!header) return null;
  const redacted = header.endsWith(`${SUFFIX}"`) || header.endsWith(SUFFIX);
  if (seesPartnerSales(role)) return redacted ? null : header;
  if (!redacted) return null;
  return header.endsWith('"') ? `${header.slice(0, -SUFFIX.length - 1)}"` : header.slice(0, -SUFFIX.length);
}
