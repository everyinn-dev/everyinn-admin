"use client";
/**
 * HK-1 "Đơn giá": one hourly rate for every hourly housekeeper, dated. The rate of a day = the latest rate whose
 * "áp dụng từ" is on or before that day, so past days keep their rate unless the owner picks a past date on purpose.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { formatVnd, vnDayLabel, vnToday } from "@/lib/housekeeping";
import type { HousekeepingRates } from "@/lib/housekeeping";
import { isDate, parseRate, rateChangeNote, rateOnDate } from "@/lib/housekeepingAdmin";
import { fieldCls, hkGet, labelCls, useHkWriter } from "./hkApi";

const fullDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export const HousekeepingRatesTab: React.FC = () => {
  const toast = useToast();
  const write = useHkWriter();
  const today = useMemo(() => vnToday(), []);
  const [data, setData] = useState<HousekeepingRates | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rate, setRate] = useState("");
  const [from, setFrom] = useState(today);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await hkGet<HousekeepingRates>("/api/housekeeping/rates", "Không tải được đơn giá.");
    setLoading(false);
    if (!r.ok || !r.body) {
      setError(r.message);
      return;
    }
    setError(null);
    setData(r.body);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const parsed = parseRate(rate);
  const note = rateChangeNote(from, today);
  const history = useMemo(() => [...(data?.rates ?? [])].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)), [data]);
  const replaced = isDate(from) ? history.find((r) => r.effectiveFrom === from) : undefined;
  const before = isDate(from) && data ? rateOnDate(data.rates, from) : null;

  const save = async () => {
    if (parsed === null) {
      toast.warning("Đơn giá không hợp lệ (0 – 10.000.000 đ/giờ).");
      return;
    }
    if (!isDate(from)) {
      toast.warning("Vui lòng chọn ngày áp dụng.");
      return;
    }
    setSaving(true);
    const r = await write<HousekeepingRates>("rate", "/api/housekeeping/rates", "POST", { hourlyRate: parsed, effectiveFrom: from }, "Không lưu được đơn giá.");
    setSaving(false);
    if (r.ok && r.body) {
      setData(r.body);
      setRate("");
      toast.success(`Đã đặt đơn giá ${formatVnd(parsed)}/giờ từ ${fullDate(from)}.`);
      return;
    }
    if (r.status === 409) {
      toast.warning(r.message || "Đơn giá vừa được thay đổi — đã tải lại.", "Dữ liệu đã thay đổi");
      void load();
      return;
    }
    toast.error(r.message);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Đơn giá hôm nay</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">{data ? `${formatVnd(data.current)}/giờ` : "—"}</p>
          <p className="text-[11px] text-emerald-800/80">1 lần dọn = 1 giờ · áp dụng chung cho mọi người dọn theo giờ</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
          <p className="text-sm font-bold text-slate-800">Đổi đơn giá</p>
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Đơn giá mới (đ/giờ)</span>
            <input inputMode="numeric" className={fieldCls} placeholder="VD: 75.000" value={rate} onChange={(e) => setRate(e.target.value)} />
            {rate && parsed === null && <span className="text-xs text-rose-600">Nhập số tiền từ 0 đến 10.000.000.</span>}
            {parsed !== null && <span className="text-xs text-slate-500">= {formatVnd(parsed)} mỗi giờ</span>}
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Áp dụng từ ngày</span>
            <input type="date" className={fieldCls} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <div className={`rounded-xl border px-3 py-2 text-xs ${note.tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 bg-slate-50 text-slate-600"}`}>
            {note.tone === "amber" ? "⚠️ " : ""}
            {note.text}
            {replaced && <span className="block mt-1">Ngày này đã có đơn giá {formatVnd(replaced.hourlyRate)} — sẽ được thay bằng đơn giá mới.</span>}
            {!replaced && before !== null && <span className="block mt-1">Đơn giá đang áp dụng cho ngày này: {formatVnd(before)}/giờ.</span>}
          </div>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => void save()} isLoading={saving} disabled={parsed === null || !isDate(from)}>
              Lưu đơn giá
            </Button>
          </div>
        </div>
      </div>

      <div className="relative rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2">
          <p className="text-sm font-bold text-slate-800">Lịch sử đơn giá</p>
          <Button size="sm" variant="ghost" onClick={() => void load()} isLoading={loading}>
            Làm mới
          </Button>
        </div>
        {error && <div className="m-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        {loading && !data && (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        )}
        {data && (
          <table className="min-w-full text-sm">
            <thead className="text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr className="border-b border-slate-100">
                <th className="px-4 py-2">Áp dụng từ</th>
                <th className="px-4 py-2 text-right">Đơn giá</th>
                <th className="px-4 py-2">Người đặt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((r) => {
                const isCurrent = r.effectiveFrom <= today && r === history.find((h) => h.effectiveFrom <= today);
                return (
                  <tr key={r.effectiveFrom} className={isCurrent ? "bg-emerald-50/60" : r.effectiveFrom > today ? "bg-sky-50/50" : ""}>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-800">
                      {r.effectiveFrom <= "2000-01-01" ? "Ban đầu" : `${vnDayLabel(r.effectiveFrom)}/${r.effectiveFrom.slice(0, 4)}`}
                      {isCurrent && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Đang áp dụng</span>}
                      {r.effectiveFrom > today && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">Sắp áp dụng</span>}
                    </td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatVnd(r.hourlyRate)}</td>
                    <td className="px-4 py-2 text-slate-500">{r.setBy ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
