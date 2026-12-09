"use client";

/**
 * PTN-L partner "Thu nhập": month range (default the last 3 months, ≤ 12) → GET /api/partner/commissions (Booking
 * Core report forced to my own partner id) → summary cards + one row per check-in month. Numbers come from Core,
 * never computed here; rows are only summed per month in case Core ever splits a month. PTN-P: when Core sends
 * per-booking `items`, a "Chi tiết đơn" table lists them — a booking the partner held and paid itself has no request
 * code, so its booking code is shown.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import {
  commissionItemRef,
  defaultIncomeRange,
  incomeRangeError,
  monthLabel,
  recentMonths,
  type CommissionMoney,
  type CommissionReport,
} from "@/lib/partnerIncome";
import { formatVnLong, formatVnd } from "@/lib/splitStayView";
import { usePartnerPortal } from "./PartnerShell";

const emptyMoney = (): CommissionMoney => ({ bookings: 0, listPrice: 0, serviceFee: 0, guestTotal: 0, commission: { provisional: 0, earned: 0, void: 0 } });

function sumByMonth(report: CommissionReport | null): (CommissionMoney & { month: string })[] {
  const byMonth = new Map<string, CommissionMoney & { month: string }>();
  for (const r of report?.rows ?? []) {
    const m = byMonth.get(r.month) ?? { month: r.month, ...emptyMoney() };
    m.bookings += r.bookings;
    m.listPrice += r.listPrice;
    m.serviceFee += r.serviceFee;
    m.guestTotal += r.guestTotal;
    m.commission.provisional += r.commission.provisional;
    m.commission.earned += r.commission.earned;
    m.commission.void += r.commission.void;
    byMonth.set(r.month, m);
  }
  return [...byMonth.values()].sort((a, b) => b.month.localeCompare(a.month));
}

const money = (v: number) => (v === 0 ? "—" : formatVnd(v));

const ITEM_TONE: Record<string, string> = { provisional: "text-amber-700", earned: "text-emerald-700", void: "text-slate-400 line-through" };

export const PartnerIncomeView: React.FC = () => {
  const { onUnauthorized } = usePartnerPortal();
  const [months] = useState(() => recentMonths());
  const [range, setRange] = useState(() => defaultIncomeRange());
  const [report, setReport] = useState<CommissionReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const etagRef = useRef<{ key: string; etag: string | null }>({ key: "", etag: null });

  const rangeError = incomeRangeError(range.from, range.to);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (incomeRangeError(range.from, range.to)) return;
      const key = `${range.from}|${range.to}`;
      setLoading(true);
      try {
        const headers: Record<string, string> = {};
        if (etagRef.current.key === key && etagRef.current.etag) headers["If-None-Match"] = etagRef.current.etag;
        const res = await fetch(`/api/partner/commissions?from=${range.from}&to=${range.to}`, { headers, cache: "no-store", signal });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        if (res.status === 304) return;
        const data = (await res.json().catch(() => null)) as (CommissionReport & { error?: string }) | null;
        if (signal?.aborted) return;
        if (!res.ok || !data || !data.totals) {
          setError(data?.error || "Không tải được thu nhập, vui lòng thử lại.");
          return;
        }
        etagRef.current = { key, etag: res.headers.get("ETag") };
        setReport(data);
        setError(null);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") setError("Lỗi kết nối khi tải thu nhập.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [range.from, range.to, onUnauthorized],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  const t = report?.totals ?? null;
  const rows = sumByMonth(report);
  const items = report?.items ?? [];
  const cards: { label: string; value: string; tone: string }[] = t
    ? [
        { label: "Số đơn", value: String(t.bookings), tone: "text-slate-900" },
        { label: "Tổng khách trả", value: formatVnd(t.guestTotal), tone: "text-slate-900" },
        { label: "Hoa hồng tạm tính", value: formatVnd(t.commission.provisional), tone: "text-amber-700" },
        { label: "Đủ điều kiện", value: formatVnd(t.commission.earned), tone: "text-emerald-700" },
        { label: "Không tính", value: formatVnd(t.commission.void), tone: "text-slate-400" },
      ]
    : [];

  const select = "min-h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-800";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">Thu nhập</h1>
          <p className="text-xs text-slate-500">Hoa hồng 10% trên tổng khách trả; đủ điều kiện khi khách đã trả phòng; đơn huỷ / no-show không tính.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-bold text-slate-500 space-y-1">
            <span className="block">Từ tháng</span>
            <select className={select} value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-500 space-y-1">
            <span className="block">Đến tháng</span>
            <select className={select} value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => load()}
            disabled={loading || Boolean(rangeError)}
            className="min-h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {loading ? "Đang tải…" : "Làm mới"}
          </button>
        </div>
      </div>

      {rangeError && <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold">{rangeError}</p>}
      {error && !rangeError && <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">⚠️ {error}</p>}

      {loading && !report ? (
        <div className="h-40 flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      ) : report ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {cards.map((c) => (
              <div key={c.label} className="rounded-2xl bg-white border border-slate-200 p-3 shadow-xs">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">{c.label}</p>
                <p className={`mt-1 text-base sm:text-lg font-extrabold tabular-nums ${c.tone}`}>{c.value}</p>
              </div>
            ))}
          </div>

          {rows.length === 0 ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center text-sm text-slate-500">
              Chưa có đơn nào nhận phòng từ {monthLabel(report.from)} đến {monthLabel(report.to)}.
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-x-auto">
              <table className="min-w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] sm:text-[11px]">
                  <tr>
                    <th className="px-3 py-2 text-left">Tháng nhận phòng</th>
                    <th className="px-3 py-2 text-right">Số đơn</th>
                    <th className="px-3 py-2 text-right">Khách trả</th>
                    <th className="px-3 py-2 text-right text-amber-700">Tạm tính</th>
                    <th className="px-3 py-2 text-right text-emerald-700">Đủ điều kiện</th>
                    <th className="px-3 py-2 text-right">Không tính</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {rows.map((r) => (
                    <tr key={r.month}>
                      <td className="px-3 py-2 font-bold text-slate-800">{monthLabel(r.month)}</td>
                      <td className="px-3 py-2 text-right">{r.bookings}</td>
                      <td className="px-3 py-2 text-right font-semibold">{money(r.guestTotal)}</td>
                      <td className="px-3 py-2 text-right font-bold text-amber-700">{money(r.commission.provisional)}</td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700">{money(r.commission.earned)}</td>
                      <td className="px-3 py-2 text-right text-slate-400 line-through">{money(r.commission.void)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {items.length > 0 && (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-x-auto">
              <p className="px-3 pt-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Chi tiết đơn</p>
              <table className="min-w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] sm:text-[11px]">
                  <tr>
                    <th className="px-3 py-2 text-left">Mã</th>
                    <th className="px-3 py-2 text-left">Nhận phòng</th>
                    <th className="px-3 py-2 text-right">Khách trả</th>
                    <th className="px-3 py-2 text-right">Hoa hồng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {items.map((it, i) => (
                    <tr key={`${commissionItemRef(it)}-${i}`}>
                      <td className="px-3 py-2 font-mono font-bold text-slate-800">{commissionItemRef(it)}</td>
                      <td className="px-3 py-2 text-slate-600">{it.checkinAt ? formatVnLong(it.checkinAt) : "—"}</td>
                      <td className="px-3 py-2 text-right font-semibold">{money(it.guestTotal)}</td>
                      <td className={`px-3 py-2 text-right font-bold ${ITEM_TONE[it.commissionStatus ?? ""] ?? "text-slate-800"}`}>{money(it.commission)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[11px] text-slate-400">Theo tháng nhận phòng · cập nhật {formatVnLong(report.computedAt)}</p>
        </>
      ) : null}
    </div>
  );
};
