"use client";
/**
 * PTN-5 Finance "Hoa hồng partner" (managers only): commission by partner × check-in month for the page's range,
 * split into tạm tính (stay not finished) / đủ điều kiện (stayed + paid) / không tính (cancelled, no-show…).
 * Numbers come from Booking Core (`/api/finance/partner-commissions`), never computed here.
 */
import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { can } from "@/lib/rbac";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { Spinner } from "@/components/ui/Spinner";

interface Money {
  bookings: number;
  listPrice: number;
  serviceFee: number;
  guestTotal: number;
  commission: { provisional: number; earned: number; void: number };
}
interface Row extends Money {
  partnerId: number;
  partnerName: string | null;
  month: string;
}
interface Report {
  from: string;
  to: string;
  basis: "checkin";
  computedAt: string;
  rows: Row[];
  totals: Money;
}

const fmt = new Intl.NumberFormat("vi-VN");
const money = (v: number) => (v === 0 ? "-" : `${fmt.format(v)} đ`);
const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

export const PartnerCommissionBlock: React.FC<{ from: string; to: string; disabled?: boolean }> = ({ from, to, disabled = false }) => {
  const role = useAdminStaff()?.role;
  const allowed = can(role, "partner_commission.view");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!allowed || disabled) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await apiFetch(`/api/finance/partner-commissions?from=${from}&to=${to}`, { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as (Report & { error?: string }) | null;
        if (!res.ok || !body) throw new Error(body?.error || "Không tải được báo cáo hoa hồng partner.");
        if (!cancelled) {
          setReport(body);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Không tải được báo cáo hoa hồng partner.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [allowed, disabled, from, to]);

  if (!allowed) return null;
  const rows = report?.rows ?? [];
  const t = report?.totals;
  // PTN-L: new partner requests carry no system fee — the column shows only when the range still has old fees
  const showFee = rows.some((r) => r.serviceFee > 0);

  return (
    <div className="rounded-2xl border border-indigo-200 bg-white shadow-2xs overflow-hidden">
      <div className="px-4 py-3 border-b border-indigo-100 bg-indigo-50/60 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-indigo-900">🤝 Hoa hồng partner</p>
          <p className="text-[11px] text-indigo-700/80">Theo tháng nhận phòng · tạm tính = chưa trả phòng, đủ điều kiện = đã ở & đã thu, không tính = huỷ / không đến</p>
        </div>
        {t && (
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="text-amber-700 font-bold">Tạm tính {money(t.commission.provisional)}</span>
            <span className="text-emerald-700 font-bold">Đủ điều kiện {money(t.commission.earned)}</span>
            <span className="text-slate-400 font-bold">Không tính {money(t.commission.void)}</span>
          </div>
        )}
      </div>
      {loading && !report ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : error && !report ? (
        <p className="px-4 py-6 text-sm text-rose-700 font-semibold">{error}</p>
      ) : rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500 text-center">Chưa có đơn nào từ partner trong khoảng thời gian này.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-3 py-2 text-left">Partner</th>
                <th className="px-3 py-2 text-left">Tháng</th>
                <th className="px-3 py-2 text-right">Đơn</th>
                <th className="px-3 py-2 text-right">Giá niêm yết</th>
                {showFee && <th className="px-3 py-2 text-right">Phí dịch vụ</th>}
                <th className="px-3 py-2 text-right">Khách trả</th>
                <th className="px-3 py-2 text-right text-amber-700">HH tạm tính</th>
                <th className="px-3 py-2 text-right text-emerald-700">HH đủ điều kiện</th>
                <th className="px-3 py-2 text-right">HH không tính</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rows.map((r) => (
                <tr key={`${r.partnerId}-${r.month}`} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-bold text-slate-800">{r.partnerName ?? `Partner #${r.partnerId}`}</td>
                  <td className="px-3 py-2 text-slate-600">{monthLabel(r.month)}</td>
                  <td className="px-3 py-2 text-right">{fmt.format(r.bookings)}</td>
                  <td className="px-3 py-2 text-right">{money(r.listPrice)}</td>
                  {showFee && <td className="px-3 py-2 text-right">{money(r.serviceFee)}</td>}
                  <td className="px-3 py-2 text-right font-semibold">{money(r.guestTotal)}</td>
                  <td className="px-3 py-2 text-right font-bold text-amber-700">{money(r.commission.provisional)}</td>
                  <td className="px-3 py-2 text-right font-bold text-emerald-700">{money(r.commission.earned)}</td>
                  <td className="px-3 py-2 text-right text-slate-400 line-through">{money(r.commission.void)}</td>
                </tr>
              ))}
            </tbody>
            {t && (
              <tfoot className="bg-indigo-50/60 font-bold tabular-nums">
                <tr>
                  <td className="px-3 py-2 text-indigo-900" colSpan={2}>
                    Tổng
                  </td>
                  <td className="px-3 py-2 text-right">{fmt.format(t.bookings)}</td>
                  <td className="px-3 py-2 text-right">{money(t.listPrice)}</td>
                  {showFee && <td className="px-3 py-2 text-right">{money(t.serviceFee)}</td>}
                  <td className="px-3 py-2 text-right">{money(t.guestTotal)}</td>
                  <td className="px-3 py-2 text-right text-amber-700">{money(t.commission.provisional)}</td>
                  <td className="px-3 py-2 text-right text-emerald-700">{money(t.commission.earned)}</td>
                  <td className="px-3 py-2 text-right text-slate-400">{money(t.commission.void)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
};
