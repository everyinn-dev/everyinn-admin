"use client";

/**
 * HK-1 "Ca của tôi": the cleanings assigned to the signed-in housekeeper, grouped by day (yesterday .. +13 days).
 * Read-only. Polls every 60 s while the tab is visible (ETag/304 honoured when the relay sends one).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { BOOKING_TYPE_LABEL } from "@/lib/partnerRequests";
import {
  CLEANING_STATE_LABEL,
  CLEANING_STATE_TONE,
  addDays,
  groupByDay,
  vnDayLabel,
  vnTime,
  vnToday,
  type HousekeepingTask,
  type HousekeepingTaskList,
} from "@/lib/housekeeping";
import { useHousekeepingPortal } from "./HousekeepingShell";

const POLL_MS = 60_000;
const DAYS_BACK = 1;
const DAYS_AHEAD = 13;

export const MyShiftsView: React.FC = () => {
  const { onUnauthorized } = useHousekeepingPortal();
  const [data, setData] = useState<HousekeepingTaskList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const etagRef = useRef<string | null>(null);
  const [today, setToday] = useState(() => vnToday());

  const load = useCallback(async () => {
    const now = vnToday();
    setToday(now);
    const qs = new URLSearchParams({ from: addDays(now, -DAYS_BACK), to: addDays(now, DAYS_AHEAD) });
    const headers: Record<string, string> = {};
    if (etagRef.current) headers["If-None-Match"] = etagRef.current;
    try {
      const res = await fetch(`/api/housekeeping/me/tasks?${qs}`, { headers, cache: "no-store" });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.status === 304) return;
      const body = (await res.json().catch(() => null)) as (HousekeepingTaskList & { error?: string }) | null;
      if (!res.ok || !body) {
        setError(body?.error ?? "Không tải được lịch dọn phòng.");
        return;
      }
      etagRef.current = res.headers.get("ETag");
      setData(body);
      setError(null);
    } catch {
      setError("Mất kết nối. Đang thử lại…");
    }
  }, [onUnauthorized]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === "visible") await load();
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || stopped) return;
      if (timer) clearTimeout(timer);
      tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  if (!data && !error) {
    return (
      <div className="h-40 flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const days = data ? groupByDay(data.tasks.filter((t) => t.state !== "void")) : [];
  const upcoming = data ? data.tasks.filter((t) => t.state === "planned").length : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">Ca của tôi</h1>
          <p className="text-xs text-slate-500">
            Mỗi lần dọn = 1 giờ, ngay sau giờ khách trả phòng. {upcoming > 0 ? `${upcoming} lần dọn sắp tới.` : ""}
          </p>
        </div>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}

      {data && days.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">
          Chưa có ca dọn nào được phân công từ {vnDayLabel(data.from)} đến {vnDayLabel(data.to)}.
        </div>
      )}

      {days.map(({ date, items }) => {
        const isToday = date === today;
        const isPast = date < today;
        return (
          <section key={date} className={`rounded-xl border bg-white ${isToday ? "border-emerald-300 ring-1 ring-emerald-200" : "border-slate-200"} ${isPast ? "opacity-75" : ""}`}>
            <h2 className={`px-3 py-2 border-b text-sm font-extrabold flex items-center justify-between ${isToday ? "bg-emerald-50 border-emerald-100 text-emerald-800" : "border-slate-100 text-slate-800"}`}>
              <span>
                {vnDayLabel(date)}
                {isToday && <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] align-middle">Hôm nay</span>}
              </span>
              <span className="text-xs font-bold text-slate-500">{items.length} lần dọn</span>
            </h2>
            <ul className="divide-y divide-slate-100">
              {[...items].sort((a, b) => a.cleanStartAt.localeCompare(b.cleanStartAt)).map((t) => (
                <ShiftCard key={t.bookingId} task={t} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
};

const ShiftCard: React.FC<{ task: HousekeepingTask }> = ({ task: t }) => {
  const cls = (t.room.roomClass ?? "").toLowerCase();
  const classTone = cls.includes("signature") ? "bg-purple-50 text-purple-700 border-purple-200" : cls.includes("haven") ? "bg-sky-50 text-sky-700 border-sky-200" : "bg-slate-50 text-slate-600 border-slate-200";
  return (
    <li className="px-3 py-3 flex items-start gap-3">
      <div className="w-16 shrink-0 text-center">
        <div className="text-base font-extrabold text-slate-900 tabular-nums">{vnTime(t.cleanStartAt)}</div>
        <div className="text-[11px] text-slate-500 tabular-nums">đến {vnTime(t.cleanEndAt)}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-slate-900">
          Phòng {t.room.roomNumber ?? t.room.name ?? t.room.id}
          {t.room.roomClass && <span className={`ml-2 px-1.5 py-0.5 rounded border text-[10px] font-bold align-middle ${classTone}`}>{t.room.roomClass}</span>}
        </div>
        <div className="text-xs text-slate-500 truncate">{t.room.propertyName ?? t.room.propertyId ?? ""}</div>
        <div className="mt-1 text-xs text-slate-600">
          {BOOKING_TYPE_LABEL[t.bookingType] ?? t.bookingType} · {t.numGuests} khách · trả phòng {vnTime(t.checkoutAt)}
        </div>
      </div>
      <span className={`shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-bold ${CLEANING_STATE_TONE[t.state]}`}>{CLEANING_STATE_LABEL[t.state]}</span>
    </li>
  );
};
