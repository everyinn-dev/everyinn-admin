"use client";

/**
 * PC-1: the "Loại trừ" part of the promotion form.
 *  - BlackoutPicker: pick dates with the calendar (one day or a range) → removable chips. No typing YYYY-MM-DD.
 *  - ExclusionMatrix: weekday × booking type grid ("CN: không giảm Combo giờ"); one tick = that type is not
 *    discounted on that weekday. Stored as rules [{ days, bookingTypes }].
 */
import React, { useMemo, useState } from "react";
import type { BookingType } from "@/types";
import type { PromotionExclusionRule } from "@/types/promotions";
import { cellsOf, dateRange, EXCLUSION_TYPES, exclusionSummary, fmtDate, groupRuns, rulesOf, WEEK } from "@/lib/promotionExclusions";

export { exclusionSummary, fmtDate } from "@/lib/promotionExclusions";

/** phone-width column heads */
const SHORT: Record<string, string> = { hourly: "Giờ", overnight: "Đêm", dayuse: "Ngày", custom: "Tuỳ" };

export function BlackoutPicker({ value, onChange }: { value: string[]; onChange: (dates: string[]) => void }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const runs = useMemo(() => groupRuns(value), [value]);
  const add = () => {
    const dates = dateRange(from, to);
    if (!dates.length) return;
    onChange([...new Set([...value, ...dates])].sort());
    setFrom("");
    setTo("");
  };
  const removeRun = (r: { from: string; to: string }) => {
    const drop = new Set(dateRange(r.from, r.to));
    onChange(value.filter((d) => !drop.has(d)));
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end [&>*]:min-w-0">
        <label className="text-[11px] font-bold text-slate-700">
          Từ ngày
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full rounded-lg bg-white border border-slate-300 px-2 py-1.5 text-xs font-semibold" />
        </label>
        <label className="text-[11px] font-bold text-slate-700">
          Đến ngày <span className="font-normal text-slate-500">(tuỳ chọn)</span>
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg bg-white border border-slate-300 px-2 py-1.5 text-xs font-semibold" />
        </label>
        <button type="button" onClick={add} disabled={!from} className="min-[400px]:col-span-2 sm:col-span-1 h-11 sm:h-[34px] px-3 rounded-lg bg-slate-900 text-white text-xs font-bold disabled:opacity-40">
          + Thêm
        </button>
      </div>
      {runs.length === 0 ? (
        <p className="text-[11px] text-slate-500">Chưa có ngày nào bị loại trừ.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Ngày không áp dụng">
          {runs.map((r) => (
            <li key={r.from} className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 pl-2.5 pr-1 py-0.5 text-[11px] font-bold text-rose-800">
              {r.from === r.to ? fmtDate(r.from) : `${fmtDate(r.from)} – ${fmtDate(r.to)}`}
              <button type="button" onClick={() => removeRun(r)} aria-label="Bỏ ngày loại trừ" className="w-5 h-5 rounded-full hover:bg-rose-100 text-rose-700">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ExclusionMatrix({
  value,
  onChange,
  activeDays,
  activeTypes,
}: {
  value: PromotionExclusionRule[];
  onChange: (rules: PromotionExclusionRule[]) => void;
  /** weekdays / booking types the promotion applies to at all (others are greyed) */
  activeDays: number[];
  activeTypes: BookingType[];
}) {
  const cells = useMemo(() => cellsOf(value), [value]);
  const toggle = (day: number, type: BookingType) => {
    const next = new Set(cells);
    const k = `${day}:${type}`;
    if (next.has(k)) next.delete(k);
    else next.add(k);
    onChange(rulesOf(next));
  };
  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-[11px] border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="text-left font-bold text-slate-500 w-10" />
              {EXCLUSION_TYPES.map((t) => (
                <th key={t.id} className={`font-bold ${activeTypes.includes(t.id) ? "text-slate-700" : "text-slate-300"}`}>
                  <span className="sm:hidden">{SHORT[t.id] ?? t.label}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEK.map((d) => (
              <tr key={d.val}>
                <th className={`text-left font-bold ${activeDays.includes(d.val) ? "text-slate-700" : "text-slate-300"}`}>{d.label}</th>
                {EXCLUSION_TYPES.map((t) => {
                  const on = cells.has(`${d.val}:${t.id}`);
                  const usable = activeDays.includes(d.val) && activeTypes.includes(t.id);
                  return (
                    <td key={t.id} className="text-center">
                      <button
                        type="button"
                        disabled={!usable && !on}
                        onClick={() => toggle(d.val, t.id)}
                        aria-pressed={on}
                        aria-label={`${d.label} không áp dụng ${t.label}`}
                        className={`w-full h-7 rounded-md border font-bold transition-all ${
                          on ? "bg-rose-600 text-white border-rose-700" : usable ? "bg-white text-slate-300 border-slate-200 hover:border-rose-300" : "bg-slate-50 text-slate-200 border-slate-100"
                        }`}
                      >
                        {on ? "✕" : "·"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">
        {value.length ? (
          <>
            Không áp dụng: <b className="text-rose-700">{exclusionSummary(value)}</b>
          </>
        ) : (
          "Bấm ô để loại trừ một hình thức thuê vào một thứ (VD: CN không giảm Combo giờ)."
        )}
      </p>
    </div>
  );
}
