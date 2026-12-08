"use client";
/**
 * JRN-1 "Tra cứu hành trình đặt phòng" (manager): one search box + filters, newest journeys first, "Tải thêm" by
 * keyset cursor. The URL keeps the query state (q, status, channel, from, to, stuck, hasError) so a search can be
 * shared or reloaded. Uses useSearchParams: mount inside <Suspense>.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import {
  CHANNEL_LABEL,
  JOURNEY_CHANNELS,
  JOURNEY_STATUSES,
  Q_MAX,
  STATUS_LABEL,
  STUCK_REASON_LABEL,
  explainError,
  filtersFromParams,
  filtersToParams,
  journeyHref,
  normalizeFilters,
  staySummary,
  vnShortStamp,
  vnToday,
  type JourneyFilters,
  type JourneyListItem,
  type JourneyListResponse,
} from "@/lib/journeys";
import { ChannelBadge, StatusBadge, StuckChips } from "./JourneyBadges";

interface Page {
  key: string;
  items: JourneyListItem[];
  nextCursor: string | null;
  error: string | null;
}

const input = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400";

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error || `Lỗi ${res.status}`;
  } catch {
    return `Lỗi ${res.status}`;
  }
}

const SearchBox: React.FC<{ initial: string; onSearch: (q: string) => void }> = ({ initial, onSearch }) => {
  const [q, setQ] = useState(initial);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(q.trim());
      }}
    >
      <input
        type="search"
        value={q}
        maxLength={Q_MAX}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Mã đơn EI-…, mã yêu cầu YC-…, mã CK EIPAY…, mã giữ phòng, bj_… hoặc 4 số cuối SĐT"
        className={`${input} flex-1 min-w-0`}
        aria-label="Tìm hành trình"
      />
      <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shrink-0">
        Tìm
      </button>
    </form>
  );
};

export const JourneySearch: React.FC = () => {
  const router = useRouter();
  const pathname = usePathname() ?? "/ops/journeys";
  const searchParams = useSearchParams();
  const toast = useToast();
  const urlKey = searchParams?.toString() ?? "";
  const today = vnToday();
  const { filters, hint } = useMemo(() => normalizeFilters(filtersFromParams(new URLSearchParams(urlKey), today)), [urlKey, today]);
  const queryKey = filtersToParams(filters).toString();

  const [page, setPage] = useState<Page | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loading = page?.key !== queryKey;

  const apply = useCallback(
    (patch: Partial<JourneyFilters>) => {
      const next = normalizeFilters({ ...filters, ...patch }).filters;
      router.replace(`${pathname}?${filtersToParams(next).toString()}`, { scroll: false });
    },
    [filters, pathname, router],
  );

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/journeys?${queryKey}`)
      .then(async (res) => {
        if (!alive) return;
        if (!res.ok) {
          const error = await readError(res);
          if (alive) setPage({ key: queryKey, items: [], nextCursor: null, error });
          return;
        }
        const data = (await res.json()) as JourneyListResponse;
        if (alive) setPage({ key: queryKey, items: data.journeys ?? [], nextCursor: data.nextCursor ?? null, error: null });
      })
      .catch(() => {
        if (alive) setPage({ key: queryKey, items: [], nextCursor: null, error: "Không tải được danh sách hành trình (mạng)." });
      });
    return () => {
      alive = false;
    };
  }, [queryKey]);

  const loadMore = async () => {
    if (!page?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await apiFetch(`/api/journeys?${filtersToParams(filters, page.nextCursor).toString()}`);
      if (!res.ok) {
        toast.error(await readError(res), "Không tải thêm được");
        return;
      }
      const data = (await res.json()) as JourneyListResponse;
      setPage((cur) =>
        cur && cur.key === queryKey
          ? { ...cur, items: [...cur.items, ...(data.journeys ?? []).filter((j) => !cur.items.some((c) => c.id === j.id))], nextCursor: data.nextCursor ?? null }
          : cur,
      );
    } catch {
      toast.error("Không tải thêm được (mạng).", "Lỗi");
    } finally {
      setLoadingMore(false);
    }
  };

  const toggle = (on: boolean) =>
    `px-3 py-2 rounded-xl border text-sm font-bold transition-colors ${on ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">🧭 Tra cứu hành trình đặt phòng</h1>
        <p className="text-xs text-slate-500 mt-0.5">Mỗi lần khách / đối tác / lễ tân đặt phòng là một hành trình: từ giữ phòng, thanh toán tới khi có đơn. Lưu 90 ngày.</p>
      </div>

      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
        <SearchBox key={filters.q} initial={filters.q} onSearch={(q) => apply({ q })} />
        <div className="flex flex-wrap items-center gap-2">
          <select className={input} value={filters.status} onChange={(e) => apply({ status: e.target.value as JourneyFilters["status"] })} aria-label="Trạng thái">
            <option value="">Mọi trạng thái</option>
            {JOURNEY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <select className={input} value={filters.channel} onChange={(e) => apply({ channel: e.target.value as JourneyFilters["channel"] })} aria-label="Kênh">
            <option value="">Mọi kênh</option>
            {JOURNEY_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-xs text-slate-500">
            Từ
            <input type="date" className={input} value={filters.from} max={filters.to} onChange={(e) => e.target.value && apply({ from: e.target.value })} />
          </label>
          <label className="flex items-center gap-1 text-xs text-slate-500">
            đến
            <input type="date" className={input} value={filters.to} min={filters.from} max={today} onChange={(e) => e.target.value && apply({ to: e.target.value })} />
          </label>
          <button type="button" className={toggle(filters.stuck)} aria-pressed={filters.stuck} onClick={() => apply({ stuck: !filters.stuck })}>
            ⚠️ Đang kẹt
          </button>
          <button type="button" className={toggle(filters.hasError)} aria-pressed={filters.hasError} onClick={() => apply({ hasError: !filters.hasError })}>
            ❗ Có lỗi
          </button>
        </div>
        {hint && <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">{hint}</p>}
        {filters.stuck && <p className="text-[11px] text-slate-500">“Đang kẹt” quét các hành trình đang mở ngay lúc này (một trang, không theo khoảng ngày).</p>}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : page?.error ? (
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-700">{page.error}</div>
      ) : !page?.items.length ? (
        <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-sm text-slate-500">Không có hành trình nào khớp.</div>
      ) : (
        <div className="space-y-2">
          {page.items.map((j) => {
            const stay = staySummary(j);
            const reasons = j.stuckReasons ?? (j.alertReasons.length ? j.alertReasons : null);
            return (
              <Link
                key={j.id}
                href={journeyHref(j.id)}
                className="block p-3.5 rounded-xl bg-white border border-slate-200 hover:border-emerald-300 hover:shadow-sm transition-all"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">{vnShortStamp(j.startedAt)}</span>
                  <ChannelBadge channel={j.channel} />
                  <StatusBadge status={j.status} />
                  <span className="text-sm font-bold text-slate-800">{j.stageLabel ?? j.stage ?? "—"}</span>
                  {j.errorCount > 0 && (
                    <span
                      className="inline-flex items-center text-[11px] font-bold px-1.5 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700"
                      title={explainError(j.lastErrorCode) ?? undefined}
                    >
                      {j.errorCount} lỗi{j.lastErrorCode ? ` · ${j.lastErrorCode}` : ""}
                    </span>
                  )}
                  <StuckChips reasons={reasons} title={(r) => STUCK_REASON_LABEL[r]} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  {stay && <span>{stay}</span>}
                  {j.bookingCode && <span className="font-mono font-bold text-emerald-700">{j.bookingCode}</span>}
                  {j.requestRef && <span className="font-mono font-bold text-indigo-700">{j.requestRef}</span>}
                  {j.paymentRef && <span className="font-mono text-slate-700">{j.paymentRef}</span>}
                  {j.phoneLast4 && <span className="font-mono text-slate-500">📞 ••{j.phoneLast4}</span>}
                  {j.startedBy.name && <span className="text-slate-500">bởi {j.startedBy.name}</span>}
                  <span className="font-mono text-[11px] text-slate-400">{j.id}</span>
                </div>
              </Link>
            );
          })}
          {page.nextCursor && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {loadingMore ? "Đang tải…" : "Tải thêm"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
