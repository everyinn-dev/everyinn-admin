"use client";

/**
 * PTN-3 partner portal shell: its own auth guard (`/api/auth/me` — 401 → /login, a staff role → its staff home),
 * a light header with the partner's name, two nav items ("Yêu cầu & Đơn của tôi", "Thu nhập"), "Đặt phòng mới ↗"
 * (PTN-L: booking moved to the landing `${LANDING_BASE_URL}/doi-tac`) and logout. No staff nav, no DepositReminderModal.
 *
 * The "Yêu cầu & Đơn của tôi" badge counts requests whose status moved since the partner last opened them
 * (localStorage per partner). The shell polls the first page of requests (ETag/304, 60 s, visible tab only); the
 * requests page hands its fresher list over with `reportRequests` so both agree.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/Spinner";
import { homePathFor } from "@/lib/rbac";
import { clearAllCache, dispatchSessionExpired, onSessionExpired } from "@/lib/localCache";
import type { BookingRequest, BookingRequestList } from "@/lib/partnerRequests";
import { changedRequestIds, markSeen, parseSeen, seenStorageKey, withBaseline, type SeenMap } from "@/lib/partnerPortalView";

export interface PartnerIdentity {
  id: number;
  fullName: string;
  role: string;
}

/** PTN-L landing partner entry (new bookings), e.g. https://saigonliving-dev.hi-everyinn.workers.dev/doi-tac */
export const landingPartnerUrl = (base: string | null | undefined): string => `${(base || "https://everyinn.vn").replace(/\/$/, "")}/doi-tac`;

type Brief = Pick<BookingRequest, "id" | "status">;

interface PartnerPortalContextValue {
  partner: PartnerIdentity;
  /** `${LANDING_BASE_URL}/doi-tac` — where partners create new bookings */
  bookingUrl: string;
  /** ids whose status changed since last opened */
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

const NAV = [
  { href: "/partner/requests", label: "Yêu cầu & Đơn của tôi", short: "Yêu cầu & Đơn", icon: "📋" },
  { href: "/partner/income", label: "Thu nhập", short: "Thu nhập", icon: "💰" },
] as const;

const BADGE_POLL_MS = 60_000;

function readSeen(partnerId: number): SeenMap {
  try {
    return parseSeen(localStorage.getItem(seenStorageKey(partnerId)));
  } catch {
    return {};
  }
}
function writeSeen(partnerId: number, seen: SeenMap) {
  try {
    localStorage.setItem(seenStorageKey(partnerId), JSON.stringify(seen));
  } catch {}
}

export const PartnerShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const [partner, setPartner] = useState<PartnerIdentity | null>(null);
  const [bookingUrl, setBookingUrl] = useState<string>(landingPartnerUrl(null));
  const [seen, setSeen] = useState<SeenMap>({});
  const [latest, setLatest] = useState<Brief[]>([]);
  const [loggingOut, setLoggingOut] = useState(false);
  const etagRef = useRef<string | null>(null);
  // the requests page polls the same list faster and reports it (reportRequests): the shell then stays quiet
  const onRequestsPageRef = useRef(false);
  useEffect(() => {
    onRequestsPageRef.current = Boolean(pathname?.startsWith("/partner/requests"));
  }, [pathname]);

  // 1. guard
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
          landingBaseUrl?: string;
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
        setBookingUrl(landingPartnerUrl(data.landingBaseUrl));
        setSeen(readSeen(data.staff.id));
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

  /** a fresher list (shell poll or the requests page): merge it, and record a baseline for requests never seen */
  const reportRequests = useCallback(
    (list: Brief[]) => {
      const briefs = list.map((r) => ({ id: r.id, status: r.status }));
      setLatest((prev) => {
        // keep ids the caller did not send (older pages) — its list is fresher for the ones it has
        const byId = new Map(prev.map((r) => [r.id, r]));
        for (const r of briefs) byId.set(r.id, r);
        return Array.from(byId.values());
      });
      if (!partner) return;
      setSeen((prev) => {
        const next = withBaseline(prev, briefs);
        if (Object.keys(next).length === Object.keys(prev).length) return prev;
        writeSeen(partner.id, next);
        return next;
      });
    },
    [partner],
  );
  const ingestRef = useRef(reportRequests);
  useEffect(() => {
    ingestRef.current = reportRequests;
  }, [reportRequests]);

  // 2. badge source: first page of my requests, ETag/304, visible tab only
  useEffect(() => {
    if (!partner) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const poll = async () => {
      if (document.visibilityState === "visible" && !onRequestsPageRef.current) {
        try {
          const headers: Record<string, string> = {};
          if (etagRef.current) headers["If-None-Match"] = etagRef.current;
          const res = await fetch("/api/partner/booking-requests?status=all", { headers, cache: "no-store" });
          if (res.status === 401) {
            dispatchSessionExpired("unauthorized");
            return;
          }
          if (res.ok) {
            etagRef.current = res.headers.get("ETag");
            const data = (await res.json()) as BookingRequestList;
            if (!stopped) ingestRef.current(data.requests);
          }
        } catch {
          /* next tick */
        }
      }
      if (!stopped) timer = setTimeout(poll, BADGE_POLL_MS);
    };
    poll();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || stopped) return;
      if (timer) clearTimeout(timer);
      poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [partner]);


  const markRequestSeen = useCallback(
    (r: Brief) => {
      if (!partner) return;
      setSeen((prev) => {
        if (prev[r.id] === r.status) return prev;
        const next = markSeen(prev, r);
        writeSeen(partner.id, next);
        return next;
      });
    },
    [partner],
  );


  const onUnauthorized = useCallback(() => dispatchSessionExpired("unauthorized"), []);

  const changedIds = useMemo(() => new Set(changedRequestIds(seen, latest)), [seen, latest]);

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

  if (!partner) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-sm text-slate-500">Đang kiểm tra phiên đăng nhập…</p>
      </div>
    );
  }

  const ctx: PartnerPortalContextValue = { partner, bookingUrl, changedIds, markRequestSeen, reportRequests, onUnauthorized };
  const badge = changedIds.size;
  const isActive = (href: string) => Boolean(pathname?.startsWith(href));

  return (
    <PartnerPortalContext.Provider value={ctx}>
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
            <Link href="/partner/requests" className="flex items-center gap-2 min-w-0">
              <span className="h-8 w-8 shrink-0 rounded-lg bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center">EI</span>
              <span className="min-w-0">
                <span className="block text-sm font-extrabold text-slate-900 leading-tight">Every Inn · Cổng đối tác</span>
                <span className="block text-[11px] text-slate-500 truncate">{partner.fullName}</span>
              </span>
            </Link>
            <nav className="hidden md:flex items-center gap-1" aria-label="Điều hướng đối tác">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={isActive(n.href) ? "page" : undefined}
                  className={`relative px-3 py-2 rounded-lg text-sm font-bold ${
                    isActive(n.href) ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {n.label}
                  {n.href === "/partner/requests" && badge > 0 && <NavBadge n={badge} />}
                </Link>
              ))}
              <a
                href={bookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
              >
                Đặt phòng mới ↗
              </a>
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

        <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 md:pb-8">{children}</main>

        {/* mobile bottom nav */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-3" aria-label="Điều hướng đối tác">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2 min-h-14 text-[11px] font-bold ${isActive(n.href) ? "text-emerald-700" : "text-slate-500"}`}
            >
              <span className="text-lg" aria-hidden>
                {n.icon}
              </span>
              {n.short}
              {n.href === "/partner/requests" && badge > 0 && <NavBadge n={badge} mobile />}
            </Link>
          ))}
          <a
            href={bookingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center justify-center gap-0.5 py-2 min-h-14 text-[11px] font-bold text-emerald-700 bg-emerald-50"
          >
            <span className="text-lg" aria-hidden>
              ➕
            </span>
            Đặt phòng mới ↗
          </a>
        </nav>
      </div>
    </PartnerPortalContext.Provider>
  );
};

const NavBadge: React.FC<{ n: number; mobile?: boolean }> = ({ n, mobile }) => (
  <span
    className={`absolute ${mobile ? "top-1 right-[calc(50%-26px)]" : "-top-1 -right-1"} min-w-5 h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center`}
    aria-label={`${n} yêu cầu vừa cập nhật`}
  >
    {n > 9 ? "9+" : n}
  </span>
);
