"use client";

/**
 * Partner portal shell: its own auth guard (`/api/auth/me` — 401 → /login, a staff role → its staff home), a light
 * header with the partner's name, one nav item ("Thu nhập") and logout. No staff nav, no DepositReminderModal.
 *
 * PTN-P: partners book (hold → pay) on the landing, so the portal is "Thu nhập" only — "Đặt phòng mới ↗", the
 * "Yêu cầu & Đơn của tôi" page and its badge poll are gone. Logout = POST /api/partner/logout (session_epoch + 1:
 * every session of the account ends, landing included). The context keeps the legacy fields so the retired request
 * components (src/components/partner/PartnerRequest*) still compile; they are no longer mounted.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/Spinner";
import { homePathFor } from "@/lib/rbac";
import { clearAllCache, dispatchSessionExpired, onSessionExpired } from "@/lib/localCache";
import type { BookingRequest } from "@/lib/partnerRequests";

export interface PartnerIdentity {
  id: number;
  fullName: string;
  role: string;
}

/** PTN-L landing partner entry (legacy request drawer link), e.g. https://saigonliving-dev.hi-everyinn.workers.dev/doi-tac */
export const landingPartnerUrl = (base: string | null | undefined): string => `${(base || "https://everyinn.vn").replace(/\/$/, "")}/doi-tac`;

type Brief = Pick<BookingRequest, "id" | "status">;

interface PartnerPortalContextValue {
  partner: PartnerIdentity;
  /** legacy (retired request components) */
  bookingUrl: string;
  /** legacy (retired request components): always empty */
  changedIds: ReadonlySet<string>;
  markRequestSeen: (r: Brief) => void;
  reportRequests: (list: Brief[]) => void;
  /** call on any 401 from a partner API */
  onUnauthorized: () => void;
}

const PartnerPortalContext = createContext<PartnerPortalContextValue | null>(null);

export function usePartnerPortal(): PartnerPortalContextValue {
  const ctx = useContext(PartnerPortalContext);
  if (!ctx) throw new Error("usePartnerPortal must be used inside PartnerShell");
  return ctx;
}

const NAV = [{ href: "/partner/income", label: "Thu nhập" }] as const;

const NO_CHANGES: ReadonlySet<string> = new Set();
const noop = () => {};

export const PartnerShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const [partner, setPartner] = useState<PartnerIdentity | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // guard: /api/auth/me re-checks a partner against the account row (active + session_epoch)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          authenticated?: boolean;
          staff?: { id: number; fullName: string; role: string };
        } | null;
        if (!alive) return;
        if (!res.ok || !data?.authenticated || !data.staff) {
          router.replace("/login");
          return;
        }
        if (data.staff.role !== "partner") {
          router.replace(homePathFor(data.staff.role));
          return;
        }
        setPartner({ id: data.staff.id, fullName: data.staff.fullName, role: data.staff.role });
      } catch {
        if (alive) router.replace("/login?reason=network_error");
      }
    })();
    return () => {
      alive = false;
    };
  }, [router]);

  useEffect(() => {
    const unsubscribe = onSessionExpired((reason) => {
      clearAllCache();
      router.push(`/login?reason=${reason}`);
    });
    return unsubscribe;
  }, [router]);

  const onUnauthorized = useCallback(() => dispatchSessionExpired("unauthorized"), []);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/partner/logout", { method: "POST" });
    } catch {
      /* the cookie is cleared server-side when reachable; go to login either way */
    }
    clearAllCache();
    router.push("/login");
    router.refresh();
  };

  if (!partner) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-500">Đang kiểm tra phiên đăng nhập…</p>
      </div>
    );
  }

  const ctx: PartnerPortalContextValue = {
    partner,
    bookingUrl: landingPartnerUrl(null),
    changedIds: NO_CHANGES,
    markRequestSeen: noop,
    reportRequests: noop,
    onUnauthorized,
  };
  const isActive = (href: string) => Boolean(pathname?.startsWith(href));

  return (
    <PartnerPortalContext.Provider value={ctx}>
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
            <Link href="/partner/income" className="flex items-center gap-2 min-w-0">
              <span className="h-8 w-8 shrink-0 rounded-lg bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center">EI</span>
              <span className="min-w-0">
                <span className="block text-sm font-extrabold text-slate-900 leading-tight">Every Inn · Cổng đối tác</span>
                <span className="block text-[11px] text-slate-500 truncate">{partner.fullName}</span>
              </span>
            </Link>
            <div className="flex items-center gap-1">
              <nav className="flex items-center gap-1" aria-label="Điều hướng đối tác">
                {NAV.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={isActive(n.href) ? "page" : undefined}
                    className={`px-3 py-2 rounded-lg text-sm font-bold ${
                      isActive(n.href) ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {n.label}
                  </Link>
                ))}
              </nav>
              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="shrink-0 min-h-10 px-3 rounded-lg border border-slate-200 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                {loggingOut ? "Đang thoát…" : "Đăng xuất"}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-8">{children}</main>
      </div>
    </PartnerPortalContext.Provider>
  );
};
