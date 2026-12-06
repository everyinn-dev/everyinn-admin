"use client";

/**
 * HK-1 housekeeper portal shell (mirrors PartnerShell): its own auth guard (`/api/auth/me` — 401 → /login, any other
 * role → its own home), a light header with the housekeeper's name, two tabs and logout. No staff nav, no
 * DepositReminderModal. Mobile-first: housekeepers use phones, so the tabs sit in a bottom bar under md.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/Spinner";
import { homePathFor } from "@/lib/rbac";
import { clearAllCache, dispatchSessionExpired, onSessionExpired } from "@/lib/localCache";

export interface HousekeeperIdentity {
  id: number;
  fullName: string;
  role: string;
}

interface HousekeepingPortalContextValue {
  housekeeper: HousekeeperIdentity;
  /** call on any 401 from a housekeeping API */
  onUnauthorized: () => void;
}

const HousekeepingPortalContext = createContext<HousekeepingPortalContextValue | null>(null);

export function useHousekeepingPortal(): HousekeepingPortalContextValue {
  const ctx = useContext(HousekeepingPortalContext);
  if (!ctx) throw new Error("useHousekeepingPortal must be used inside HousekeepingShell");
  return ctx;
}

const NAV = [
  { href: "/housekeeping", label: "Ca của tôi", icon: "🧹" },
  { href: "/housekeeping/income", label: "Thu nhập tháng", icon: "💰" },
] as const;

export const HousekeepingShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const [housekeeper, setHousekeeper] = useState<HousekeeperIdentity | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        const data = (await res.json().catch(() => null)) as { authenticated?: boolean; staff?: { id: number; fullName: string; role: string } } | null;
        if (!alive) return;
        if (!res.ok || !data?.authenticated || !data.staff) {
          router.replace("/login");
          return;
        }
        if (data.staff.role !== "housekeeping") {
          router.replace(homePathFor(data.staff.role));
          return;
        }
        setHousekeeper({ id: data.staff.id, fullName: data.staff.fullName, role: data.staff.role });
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
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* the cookie is cleared server-side when reachable; go to login either way */
    }
    clearAllCache();
    router.push("/login");
    router.refresh();
  };

  if (!housekeeper) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-500">Đang kiểm tra phiên đăng nhập…</p>
      </div>
    );
  }

  const isActive = (href: string) => (href === "/housekeeping" ? pathname === "/housekeeping" : pathname?.startsWith(href));

  return (
    <HousekeepingPortalContext.Provider value={{ housekeeper, onUnauthorized }}>
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
          <div className="max-w-3xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
            <Link href="/housekeeping" className="flex items-center gap-2 min-w-0">
              <span className="h-8 w-8 shrink-0 rounded-lg bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center">EI</span>
              <span className="min-w-0">
                <span className="block text-sm font-extrabold text-slate-900 leading-tight">Every Inn · Housekeeping</span>
                <span className="block text-[11px] text-slate-500 truncate">{housekeeper.fullName}</span>
              </span>
            </Link>
            <nav className="hidden md:flex items-center gap-1" aria-label="Điều hướng housekeeping">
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
        </header>

        <main className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 md:pb-8">{children}</main>

        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-2" aria-label="Điều hướng housekeeping">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-14 text-[11px] font-bold ${isActive(n.href) ? "text-emerald-700" : "text-slate-500"}`}
            >
              <span className="text-lg" aria-hidden>
                {n.icon}
              </span>
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
    </HousekeepingPortalContext.Provider>
  );
};
