"use client";
/**
 * HK-1 "Báo cáo tháng": hours and pay per hourly housekeeper (live, no month close). Counted = confirmed bookings whose
 * checkout passed + extra hours; "dự kiến" = cleanings still to come. Clicking a row shows exactly what that
 * housekeeper sees in their portal (shared HousekeeperMonthView).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { HousekeeperMonthView } from "@/components/housekeeping/HousekeeperMonthView";
import { formatHours, formatVnd, monthLabel, reportAsText, shiftMonth, vnToday } from "@/lib/housekeeping";
import type { HousekeeperAccount, HousekeepingReport } from "@/lib/housekeeping";
import { mergeReportRows } from "@/lib/housekeepingAdmin";
import { fieldCls, hkGet, labelCls } from "./hkApi";

export const HousekeepingReportTab: React.FC<{ housekeepers: HousekeeperAccount[] }> = ({ housekeepers }) => {
  const toast = useToast();
  const [month, setMonth] = useState(() => vnToday().slice(0, 7));
  const [report, setReport] = useState<HousekeepingReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ id: number; report: HousekeepingReport | null } | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await hkGet<HousekeepingReport>(`/api/housekeeping/report?month=${month}`, "Không tải được báo cáo housekeeping.");
    setLoading(false);
    if (!r.ok || !r.body) {
      setError(r.message);
      return;
    }
    setError(null);
    setReport(r.body);
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeMonth = (next: string | ((m: string) => string)) => {
    setViewing(null);
    setMonth(next);
  };

  const open = async (housekeeperId: number) => {
    setViewing({ id: housekeeperId, report: null });
    const r = await hkGet<HousekeepingReport>(`/api/housekeeping/report?month=${month}&housekeeperId=${housekeeperId}`, "Không tải được chi tiết người dọn.");
    if (!r.ok || !r.body) {
      toast.error(r.message);
      setViewing(null);
      return;
    }
    setViewing({ id: housekeeperId, report: r.body });
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const rows = useMemo(() => (report ? mergeReportRows(report, housekeepers) : []), [report, housekeepers]);
  const t = report?.totals;
  const viewingName = viewing ? rows.find((r) => r.housekeeperId === viewing.id)?.name ?? `#${viewing.id}` : "";

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportAsText({ month: report.month, rows, totals: report.totals }));
      toast.success("Đã sao chép bảng — dán vào Zalo / Excel để trả lương.");
    } catch {
      toast.error("Trình duyệt không cho sao chép. Vui lòng thử lại.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-col gap-1">
          <span className={labelCls}>Tháng</span>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" aria-label="Tháng trước" onClick={() => changeMonth((m) => shiftMonth(m, -1))}>
              ‹
            </Button>
            <input type="month" className={fieldCls} value={month} onChange={(e) => e.target.value && changeMonth(e.target.value)} />
            <Button size="sm" variant="outline" aria-label="Tháng sau" onClick={() => changeMonth((m) => shiftMonth(m, 1))}>
              ›
            </Button>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void load()} isLoading={loading}>
          Làm mới
        </Button>
        <Button size="sm" variant="outline" onClick={() => void copy()} disabled={!report}>
          📋 Sao chép bảng
        </Button>
        {report && (
          <p className="ml-auto text-[11px] text-slate-500">
            Số liệu luôn cập nhật theo dữ liệu hiện tại (không khoá sổ). Đơn giá:{" "}
            {report.rates
              .map((r) => `${formatVnd(r.hourlyRate)}/giờ${r.effectiveFrom > `${report.month}-01` ? ` từ ${r.effectiveFrom.slice(8, 10)}/${r.effectiveFrom.slice(5, 7)}` : ""}`)
              .join(" → ")}
          </p>
        )}
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {t && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
            <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Tổng phải trả</p>
            <p className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">{formatVnd(t.amount)}</p>
            <p className="text-[11px] text-emerald-800/80">{monthLabel(month)}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className={labelCls}>Tổng giờ đã tính</p>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{formatHours(t.totalMinutes)}</p>
            <p className="text-[11px] text-slate-500">
              {t.cleanings.counted} lần dọn + {formatHours(t.extraMinutes)} phát sinh
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
            <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Dự kiến thêm</p>
            <p className="mt-1 text-xl font-bold text-amber-900 tabular-nums">{formatVnd(t.plannedAmount)}</p>
            <p className="text-[11px] text-amber-800/80">
              {t.cleanings.planned} ca chưa đến giờ / chưa xác nhận · {formatHours(t.plannedMinutes)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <p className={labelCls}>Không tính</p>
            <p className="mt-1 text-xl font-bold text-slate-700 tabular-nums">{t.cleanings.void}</p>
            <p className="text-[11px] text-slate-500">ca của đơn huỷ / không đến</p>
          </div>
        </div>
      )}

      <div className="relative rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-x-auto">
        {loading && !report && (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        )}
        {report && rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">Chưa có người dọn theo giờ nào trong tháng này.</p>}
        {report && rows.length > 0 && t && (
          <table className="min-w-full text-sm tabular-nums">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr className="border-b border-slate-200">
                <th className="px-4 py-2.5 text-left">Người dọn</th>
                <th className="px-4 py-2.5 text-right">Lần dọn đã tính</th>
                <th className="px-4 py-2.5 text-right">Giờ phát sinh</th>
                <th className="px-4 py-2.5 text-right">Tổng giờ</th>
                <th className="px-4 py-2.5 text-right">Thành tiền</th>
                <th className="px-4 py-2.5 text-right">Dự kiến thêm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr
                  key={r.housekeeperId}
                  tabIndex={0}
                  role="button"
                  aria-label={`Xem chi tiết ${r.name ?? ""}`}
                  onClick={() => void open(r.housekeeperId)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), void open(r.housekeeperId))}
                  className={`cursor-pointer hover:bg-emerald-50/50 focus:outline-none focus:bg-emerald-50 ${viewing?.id === r.housekeeperId ? "bg-emerald-50" : ""}`}
                >
                  <td className="px-4 py-2.5 text-left font-semibold text-slate-800">
                    {r.name ?? `#${r.housekeeperId}`}
                    {!r.hasAccount && <span className="ml-2 text-[10px] font-normal text-slate-400">(tài khoản đã xoá)</span>}
                    {r.hasAccount && !r.isActive && <span className="ml-2 text-[10px] font-normal text-slate-400">(đã khoá)</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right">{r.cleanings.counted}</td>
                  <td className="px-4 py-2.5 text-right">{formatHours(r.extraMinutes)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{formatHours(r.totalMinutes)}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-emerald-800">{formatVnd(r.amount)}</td>
                  <td className="px-4 py-2.5 text-right text-amber-700">
                    {r.plannedAmount ? `${formatVnd(r.plannedAmount)} · ${r.cleanings.planned} ca` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                <td className="px-4 py-2.5 text-left">Tổng</td>
                <td className="px-4 py-2.5 text-right">{t.cleanings.counted}</td>
                <td className="px-4 py-2.5 text-right">{formatHours(t.extraMinutes)}</td>
                <td className="px-4 py-2.5 text-right">{formatHours(t.totalMinutes)}</td>
                <td className="px-4 py-2.5 text-right text-emerald-800">{formatVnd(t.amount)}</td>
                <td className="px-4 py-2.5 text-right text-amber-700">{t.plannedAmount ? formatVnd(t.plannedAmount) : "—"}</td>
              </tr>
            </tfoot>
          </table>
        )}
        {loading && report && <div className="absolute inset-x-0 top-0 h-0.5 bg-emerald-500/70 animate-pulse" />}
      </div>
      {report && <p className="text-[11px] text-slate-500">Bấm vào một dòng để xem đúng màn hình người dọn đó thấy.</p>}

      {viewing && (
        <div ref={detailRef} className="rounded-2xl border border-sky-200 bg-white shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-sky-100 bg-sky-50 px-4 py-2.5">
            <p className="text-sm font-bold text-sky-900">👀 Xem như người dọn thấy — {viewingName}</p>
            <Button size="sm" variant="ghost" onClick={() => setViewing(null)}>
              Đóng
            </Button>
          </div>
          <div className="p-3 sm:p-4 bg-slate-50">
            {viewing.report ? (
              <HousekeeperMonthView report={viewing.report} housekeeperId={viewing.id} />
            ) : (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
