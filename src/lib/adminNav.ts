/**
 * Visibility rules for Admin navigation menus (desktop Sidebar + mobile bottom bar).
 * Kept dependency-free so Node tests verify the exact filtering logic used by UI shells.
 */
export const AI_MENU_PATHS = ["/agent-inbox", "/agent-config"] as const;

/**
 * PTN-P: partners no longer send requests without payment (they hold + pay on the landing), so the manager-side
 * partner request queue is legacy: its entry points (Topbar bell, popup, "/bookings" partner tab) are hidden.
 * The /partner-requests page and its components stay (reachable by URL) until the queue is retired for good.
 */
export const LEGACY_PARTNER_REQUESTS_NAV = false;

export interface NavVisibilityContext {
  isManager: boolean;
  aiNavEnabled: boolean;
}

export function isAiMenuPath(href: string): boolean {
  return (AI_MENU_PATHS as readonly string[]).includes(href);
}

export function filterSidebarManagerItems<T extends { href: string }>(
  items: readonly T[],
  ctx: NavVisibilityContext,
): T[] {
  if (!ctx.isManager) return [];
  return items.filter((item) => !isAiMenuPath(item.href) || ctx.aiNavEnabled);
}

export function showMobileAiNavButton(ctx: NavVisibilityContext): boolean {
  return ctx.isManager && ctx.aiNavEnabled;
}

