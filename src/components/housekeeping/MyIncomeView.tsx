"use client";

/** HK-1 "Thu nhập tháng": the signed-in housekeeper's month (Core computes hours and pay). Read-only. */
import React, { useCallback, useEffect, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { monthLabel, shiftMonth, vnToday, type HousekeepingReport } from "@/lib/housekeeping";
import { HousekeeperMonthView } from "./HousekeeperMonthView";
import { useHousekeepingPortal } from "./HousekeepingShell";

export const MyIncomeView: React.FC = () => {
  const { housekeeper, onUnauthorized } = useHousekeepingPortal();
  const thisMonth = vnToday().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [report, setReport] = useState<HousekeepingReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (m: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/housekeeping/me/report?month=${encodeURIComponent(m)}`, { cache: "no-store" });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const body = (await res.json().catch(() => null)) as (HousekeepingReport & { error?: string }) | null;
        if (!res.ok || !body) {
          setError(body?.error ?? "Không tải được số liệu tháng.");
          setReport(null);
          return;
        }
        setReport(body);
      } catch {
        setError("Mất kết nối. Vui lòng thử lại.");
      } finally {
        setLoading(false);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    load(month);
  }, [load, month]);

  const hkId = report?.detail?.housekeeperId ?? housekeeper.id;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-extrabold text-slate-900">Thu nhập tháng</h1>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="h-10 w-10 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
            aria-label="Tháng trước"
          >
            ‹
          </button>
          <span className="min-w-28 text-center text-sm font-extrabold text-slate-800">{monthLabel(month)}</span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            disabled={month >= thisMonth}
            className="h-10 w-10 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Tháng sau"
          >
            ›
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => load(month)} className="text-xs font-bold underline cursor-pointer">
            Thử lại
          </button>
        </div>
      )}

      {loading && !report ? (
        <div className="h-40 flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      ) : report ? (
        <div className={loading ? "opacity-60 transition-opacity" : ""}>
          <HousekeeperMonthView report={report} housekeeperId={hkId} />
          <p className="mt-3 text-[11px] text-slate-400">Số liệu tính đến {new Date(report.computedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}. Có thắc mắc, liên hệ quản lý.</p>
        </div>
      ) : null}
    </div>
  );
};
