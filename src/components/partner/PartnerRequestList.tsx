"use client";

/**
 * PTN-3 "Yêu cầu & Đơn của tôi": tabs Đang chờ / Đã tạo đơn / Đã đóng, cards, "Xem thêm" (keyset `before`), the
 * detail drawer at `?request=<id>`.
 *
 * Freshness: the first page of ALL my requests is polled with ETag/304, adaptive 20 → 40 → 60 s, only while the tab is
 * visible (dashboard pattern). A status that moved since the previous poll raises a toast; any change re-reads the
 * open tab's first page and the drawer.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import {
  BOOKING_TYPE_LABEL,
  PARTNER_STATUS_LABEL,
  STATUS_TONE,
  requestBucket,
  type BookingRequest,
  type BookingRequestList,
  type RequestStatus,
} from "@/lib/partnerRequests";
import { branchLabel } from "@/lib/roomClasses";
import { formatVnShort, formatVnd } from "@/lib/splitStayView";
import { usePartnerPortal } from "./PartnerShell";
import { PartnerRequestDetailDrawer } from "./PartnerRequestDetailDrawer";

type Tab = "open" | "created" | "closed";
const TABS: { key: Tab; label: string; filter: string }[] = [
  { key: "open", label: "Đang chờ", filter: "open" },
  { key: "created", label: "Đã tạo đơn", filter: "approved" },
  { key: "closed", label: "Đã đóng", filter: "closed" },
];

const POLL_STEPS = [20_000, 40_000, 60_000];

export const PartnerRequestList: React.FC = () => {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const { changedIds, markRequestSeen, reportRequests, onUnauthorized } = usePartnerPortal();

  const selectedId = params?.get("request") ?? null;
  const tabParam = params?.get("tab");
  const tab: Tab = tabParam === "created" || tabParam === "closed" ? tabParam : "open";

  const [items, setItems] = useState<BookingRequest[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState<BookingRequestList["counts"] | null>(null);
  const [allLatest, setAllLatest] = useState<Map<string, BookingRequest>>(new Map());

  const knownStatus = useRef<Map<string, RequestStatus> | null>(null);
  const etagRef = useRef<string | null>(null);
  const stepRef = useRef(0);

  const setQuery = useCallback(
    (patch: Record<string, string | null>) => {
      const q = new URLSearchParams(params?.toString() ?? "");
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) q.delete(k);
        else q.set(k, v);
      }
      const s = q.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const fetchPage = useCallback(
    async (t: Tab, before?: string | null): Promise<BookingRequestList | null> => {
      const q = new URLSearchParams({ status: TABS.find((x) => x.key === t)!.filter });
      if (before) q.set("before", before);
      const res = await fetch(`/api/partner/booking-requests?${q}`, { cache: "no-store" });
      if (res.status === 401) {
        onUnauthorized();
        return null;
      }
      const data = (await res.json().catch(() => ({}))) as BookingRequestList & { error?: string };
      if (!res.ok) throw new Error(data.error || "Không tải được danh sách yêu cầu.");
      return data;
    },
    [onUnauthorized],
  );

  const inTab = useCallback((t: Tab, r: BookingRequest) => requestBucket(r.status) === t, []);

  /** first page of the tab; older pages already loaded stay below unless they left the tab */
  const reloadTab = useCallback(
    async (t: Tab, opts: { reset?: boolean } = {}) => {
      if (opts.reset) setLoading(true);
      try {
        const data = await fetchPage(t);
        if (!data) return;
        const first = data.requests.filter((r) => inTab(t, r));
        setItems((prev) => {
          if (opts.reset) return first;
          const ids = new Set(first.map((r) => r.id));
          return [...first, ...prev.filter((r) => !ids.has(r.id) && inTab(t, r))];
        });
        if (opts.reset) setCursor(data.nextCursor?.before ?? null);
        setCounts(data.counts);
        setError(null);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [fetchPage, inTab],
  );

  useEffect(() => {
    reloadTab(tab, { reset: true });
  }, [tab, reloadTab]);

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const data = await fetchPage(tab, cursor);
      if (!data) return;
      setItems((prev) => {
        const ids = new Set(prev.map((r) => r.id));
        return [...prev, ...data.requests.filter((r) => !ids.has(r.id) && inTab(tab, r))];
      });
      setCursor(data.nextCursor?.before ?? null);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  // ── polling the newest of ALL my requests (status changes → toast + refresh) ──
  const tabRef = useRef(tab);
  // the toast context value is a new object on every provider render: read it through a ref so the poll loop is stable
  const toastRef = useRef(toast);
  useEffect(() => {
    tabRef.current = tab;
    toastRef.current = toast;
  }, [tab, toast]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const tick = async () => {
      let changed = false;
      if (document.visibilityState === "visible") {
        try {
          const headers: Record<string, string> = {};
          if (etagRef.current) headers["If-None-Match"] = etagRef.current;
          const res = await fetch("/api/partner/booking-requests?status=all", { headers, cache: "no-store" });
          if (res.status === 401) {
            onUnauthorized();
            return;
          }
          if (res.ok) {
            etagRef.current = res.headers.get("ETag");
            const data = (await res.json()) as BookingRequestList;
            changed = true;
            const prev = knownStatus.current;
            const next = new Map<string, RequestStatus>();
            for (const r of data.requests) {
              next.set(r.id, r.status);
              const was = prev?.get(r.id);
              if (prev && was && was !== r.status) {
                const t = toastRef.current;
                const say = r.status === "approved" ? t.success : r.status === "rejected" ? t.warning : t.info;
                say(`${r.ref}: ${PARTNER_STATUS_LABEL[r.status]}`, "Yêu cầu vừa cập nhật");
              }
            }
            knownStatus.current = next;
            if (!stopped) {
              setAllLatest(new Map(data.requests.map((r) => [r.id, r])));
              reportRequests(data.requests);
              if (prev) await reloadTab(tabRef.current);
            }
          }
        } catch {
          /* keep the last list; try again next tick */
        }
      }
      stepRef.current = changed ? 0 : Math.min(POLL_STEPS.length - 1, stepRef.current + 1);
      if (!stopped) timer = setTimeout(tick, POLL_STEPS[stepRef.current]);
    };

    tick();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || stopped) return;
      if (timer) clearTimeout(timer);
      stepRef.current = 0;
      tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [onUnauthorized, reloadTab, reportRequests]);

  // the drawer's freshest copy also updates the card
  const onLoaded = useCallback(
    (r: BookingRequest) => {
      markRequestSeen(r);
      setItems((prev) => prev.map((x) => (x.id === r.id ? r : x)));
    },
    [markRequestSeen],
  );
  const closeDrawer = useCallback(() => setQuery({ request: null }), [setQuery]);
  const afterChange = useCallback(() => {
    etagRef.current = null;
    stepRef.current = 0;
    reloadTab(tabRef.current);
  }, [reloadTab]);

  const visible = useMemo(() => items.filter((r) => inTab(tab, r)), [items, tab, inTab]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">Yêu cầu & Đơn của tôi</h1>
        <p className="text-xs sm:text-sm text-slate-500">Tự cập nhật khi chủ nhà xử lý yêu cầu. Hoa hồng chỉ đủ điều kiện khi khách hoàn tất lưu trú.</p>
      </div>

      <div className="flex gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 w-full sm:w-auto sm:inline-flex" role="tablist">
        {TABS.map((t) => {
          const on = t.key === tab;
          const n = t.key === "open" ? counts?.open : undefined;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setQuery({ tab: t.key === "open" ? null : t.key })}
              className={`flex-1 sm:flex-none min-h-10 px-3 rounded-lg text-sm font-bold cursor-pointer ${on ? "bg-white text-emerald-800 shadow-2xs border border-emerald-200" : "text-slate-600"}`}
            >
              {t.label}
              {n ? <span className="ml-1.5 text-[11px] px-1.5 rounded-full bg-amber-100 text-amber-800">{n}</span> : null}
            </button>
          );
        })}
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">⚠️ {error}</div>}

      {loading ? (
        <div className="h-40 flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center text-sm text-slate-600">
          {tab === "open" ? "Chưa có yêu cầu nào đang chờ duyệt." : tab === "created" ? "Chưa có yêu cầu nào được tạo đơn." : "Chưa có yêu cầu nào đã đóng."}
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visible.map((r) => {
            const fresh = allLatest.get(r.id);
            const req = fresh && fresh.updatedAt > r.updatedAt ? fresh : r;
            const isNew = changedIds.has(req.id);
            const rooms = req.segments.map((s) => s.room.name).join(" → ");
            return (
              <li key={req.id}>
                <button
                  type="button"
                  onClick={() => setQuery({ request: req.id })}
                  className={`w-full text-left rounded-2xl bg-white border p-4 shadow-xs hover:border-emerald-300 cursor-pointer space-y-2 ${isNew ? "border-amber-300 ring-2 ring-amber-100" : "border-slate-200"}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                        {req.ref}
                        {isNew && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Mới cập nhật</span>}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{req.guest.name}</p>
                    </div>
                    <span className={`shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full border ${STATUS_TONE[req.status]}`}>{PARTNER_STATUS_LABEL[req.status]}</span>
                  </div>
                  <p className="text-xs text-slate-700">
                    {BOOKING_TYPE_LABEL[req.bookingType]} · {branchLabel(req.propertyId)} · {formatVnShort(req.checkinAt)} → {formatVnShort(req.checkoutAt)}
                  </p>
                  <p className="text-xs text-slate-700 truncate">
                    {req.isSplit && <span className="font-bold text-sky-700">🔀 Ghép {req.segments.length} chặng · </span>}
                    {rooms}
                  </p>
                  <div className="flex items-end justify-between gap-2 pt-1 border-t border-slate-100">
                    <div className="text-xs">
                      <span className="text-slate-500">Khách trả </span>
                      <span className="font-extrabold text-slate-900">{formatVnd(req.pricing.guestTotal)}</span>
                    </div>
                    <div className="text-xs text-emerald-700 font-bold">Hoa hồng {formatVnd(req.pricing.commission)}</div>
                  </div>
                  {req.isOpen && <p className="text-[11px] text-amber-700 font-semibold">⏳ Hạn xử lý {formatVnShort(req.expiresAt)}</p>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && cursor && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="min-h-10 px-4 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {loadingMore ? "Đang tải…" : "Xem thêm"}
          </button>
        </div>
      )}

      {selectedId && (
        <PartnerRequestDetailDrawer
          key={selectedId}
          requestId={selectedId}
          listUpdatedAt={allLatest.get(selectedId)?.updatedAt}
          onClose={closeDrawer}
          onLoaded={onLoaded}
          onChanged={afterChange}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
};
