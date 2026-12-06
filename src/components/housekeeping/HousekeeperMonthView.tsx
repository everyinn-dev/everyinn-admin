"use client";

/**
 * HK-1 one housekeeper's month (shared by the housekeeper portal "Thu nhập tháng" and the owner's /finance/housekeeping
 * report): totals cards, then every cleaning and extra-hours entry with its amount. Presentational only; Booking Core
 * computed every number. Never shows guest names.
 */
import React from "react";
import {
  CLEANING_STATE_LABEL,
  CLEANING_STATE_TONE,
  emptyMonthTotals,
  formatHours,
  formatVnd,
  monthLabel,
  vnDayLabel,
  vnTime,
  type HousekeepingReport,
  type MonthTotals,
} from "@/lib/housekeeping";

export interface HousekeeperMonthViewProps {
  report: HousekeepingReport;
  housekeeperId: number;
}

export const HousekeeperMonthView: React.FC<HousekeeperMonthViewProps> = ({ report, housekeeperId }) => {
  const row = report.rows.find((r) => r.housekeeperId === housekeeperId);
  const t: MonthTotals = row ?? emptyMonthTotals();
  const detail = report.detail && report.detail.housekeeperId === housekeeperId ? report.detail : null;
  const rates = report.rates;
  const rateText =
    rates.length === 0 ? "—" : rates.length === 1 ? `${formatVnd(rates[0]!.hourlyRate)}/giờ` : "Theo ngày";

  const cleanings = detail ? [...detail.cleanings].sort((a, b) => a.cleanStartAt.localeCompare(b.cleanStartAt)) : [];
  const extras = detail ? [...detail.extras].sort((a, b) => a.workDate.localeCompare(b.workDate)) : [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
        <Stat label="Số lần dọn (đã tính)" value={String(t.cleanings.counted)} sub={formatHours(t.cleaningMinutes)} />
        <Stat label="Giờ phát sinh" value={formatHours(t.extraMinutes)} />
        <Stat label="Tổng giờ" value={formatHours(t.totalMinutes)} />
        <Stat label="Đơn giá" value={rateText} />
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Thành tiền</div>
          <div className="mt-1 text-xl font-extrabold text-emerald-800">{formatVnd(t.amount)}</div>
        </div>
      </div>

      {rates.length > 1 && (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
          <span className="font-bold text-slate-700">Đơn giá trong {monthLabel(report.month).toLowerCase()}: </span>
          {rates.map((r, i) => (
            <span key={r.effectiveFrom}>
              {i > 0 && " · "}
              từ {vnDayLabel(r.effectiveFrom)}/{r.effectiveFrom.slice(0, 4)}: {formatVnd(r.hourlyRate)}/giờ
            </span>
          ))}
        </div>
      )}

      {(t.cleanings.planned > 0 || t.plannedMinutes > 0) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <span className="font-bold">Dự kiến thêm:</span> {t.cleanings.planned} lần dọn · {formatHours(t.plannedMinutes)} · {formatVnd(t.plannedAmount)}
          <span className="block text-xs text-amber-700">Được tính khi khách đã trả phòng và đơn đã xác nhận.</span>
        </div>
      )}
      {t.cleanings.void > 0 && (
        <p className="text-xs text-slate-500">{t.cleanings.void} lần dọn của đơn huỷ / không đến không được tính.</p>
      )}

      {detail && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <h3 className="px-3 py-2 border-b border-slate-100 text-sm font-extrabold text-slate-800">Lần dọn ({cleanings.length})</h3>
          {cleanings.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate-500">Chưa có lần dọn nào trong tháng.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {cleanings.map((c) => (
                <li key={c.bookingId} className="px-3 py-2 flex items-center gap-3 text-sm">
                  <div className="w-20 shrink-0">
                    <div className="font-bold text-slate-800">{vnDayLabel(c.cleaningDate)}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {vnTime(c.cleanStartAt)}–{vnTime(c.cleanEndAt)}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-800 truncate">
                      {c.room.propertyName ?? c.room.propertyId ?? ""} · {c.room.roomNumber ?? c.room.name ?? c.room.id}
                    </div>
                    <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold ${CLEANING_STATE_TONE[c.state]}`}>
                      {CLEANING_STATE_LABEL[c.state]}
                    </span>
                  </div>
                  <div className={`shrink-0 text-right tabular-nums font-bold ${c.state === "void" ? "text-slate-400 line-through" : c.state === "planned" ? "text-amber-700" : "text-slate-800"}`}>
                    {c.amount != null ? formatVnd(c.amount) : formatHours(c.minutes)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {detail && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <h3 className="px-3 py-2 border-b border-slate-100 text-sm font-extrabold text-slate-800">Giờ phát sinh ({extras.length})</h3>
          {extras.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate-500">Không có giờ phát sinh.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {extras.map((x) => (
                <li key={x.id} className="px-3 py-2 flex items-center gap-3 text-sm">
                  <div className="w-20 shrink-0 font-bold text-slate-800">{vnDayLabel(x.workDate)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-800">
                      {x.kindLabel} · {formatHours(x.minutes)}
                    </div>
                    {x.note && <div className="text-xs text-slate-500 break-words">{x.note}</div>}
                  </div>
                  <div className="shrink-0 text-right tabular-nums font-bold text-slate-800">{x.amount != null ? formatVnd(x.amount) : "—"}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string; sub?: string }> = ({ label, value, sub }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-3">
    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</div>
    <div className="mt-1 text-lg font-extrabold text-slate-800">{value}</div>
    {sub && <div className="text-xs text-slate-500">{sub}</div>}
  </div>
);
