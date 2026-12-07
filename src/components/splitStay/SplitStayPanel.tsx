"use client";

/**
 * SPL-1 shared split-stay panel ("Cho phép ghép phòng trong suốt kì nghỉ") — staff "Tìm & Đặt Phòng" and the partner
 * portal. Shows ≤ 3 Core plans: segments, move times, nights × price, totals, "Cùng hạng" / "Đổi hạng"; with
 * `showPartner` also Khách trả / Hoa hồng. The Core quote stays authoritative; this only displays its numbers.
 */
import React from "react";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import { branchLabel, classLabel, classMeta } from "@/lib/roomClasses";
import { formatBps, hasServiceFee } from "@/lib/partnerRequests";
import {
  formatVnd,
  formatVnShort,
  planCopyText,
  planKindLabel,
  planPartnerAmounts,
  showSplitHint,
  type SplitStayPlan,
  type SplitStayResult,
} from "@/lib/splitStayView";

interface SplitStayPanelProps {
  result: SplitStayResult | null;
  loading?: boolean;
  error?: string | null;
  /** partner portal: show Khách trả / Hoa hồng per plan */
  showPartner?: boolean;
  /** "Gửi yêu cầu với phương án này" (partner) — omitted = view only */
  onPick?: (plan: SplitStayPlan) => void;
  pickLabel?: string;
  /** staff: "Sao chép phương án" (plain text, no guest data) */
  allowCopy?: boolean;
}

/** "Chỉ còn N phòng trống suốt kỳ nghỉ — có thể ghép phòng" when fewer than 3 rooms are free for the whole stay. */
export const SplitStayHint: React.FC<{ result: SplitStayResult | null }> = ({ result }) => {
  if (!result || !showSplitHint(result)) return null;
  const n = result.continuousAvailable ?? 0;
  return (
    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-semibold flex items-start gap-2">
      <span aria-hidden>🔀</span>
      <span>
        {n === 0 ? "Không còn phòng nào trống suốt kỳ nghỉ" : `Chỉ còn ${n} phòng trống suốt kỳ nghỉ`} — có thể ghép phòng
        {result.plans.length > 0 ? " (xem phương án bên dưới)." : "."}
      </span>
    </div>
  );
};

const PlanCard: React.FC<{
  plan: SplitStayPlan;
  propertyId: string;
  showPartner: boolean;
  onPick?: (plan: SplitStayPlan) => void;
  pickLabel: string;
  allowCopy: boolean;
}> = ({ plan, propertyId, showPartner, onPick, pickLabel, allowCopy }) => {
  const toast = useToast();
  const pp = showPartner ? planPartnerAmounts(plan) : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(planCopyText(plan, { branch: branchLabel(propertyId), classLabel }));
      toast.success("Đã sao chép phương án ghép phòng.");
    } catch {
      toast.error("Không sao chép được — trình duyệt chặn bộ nhớ tạm.");
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden flex flex-col">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold text-slate-900">Phương án {plan.rank}</span>
        <div className="flex items-center gap-1.5">
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
              plan.kind === "same_class" ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            {planKindLabel(plan)}
          </span>
          <span className="text-[11px] font-semibold text-slate-500">Đổi phòng {plan.moves} lần</span>
        </div>
      </div>

      <ol className="px-4 py-3 space-y-2.5 flex-1">
        {plan.segments.map((s, i) => {
          const meta = classMeta(s.room.roomClass);
          const move = i > 0 ? plan.moveSummary[i - 1] : null;
          const perNight = s.nights > 0 ? Math.round(s.price.subtotal / s.nights) : s.price.subtotal;
          return (
            <li key={`${s.index}-${s.room.id}`} className="space-y-1">
              {move && (
                <p className="text-[11px] font-bold text-sky-700 flex items-center gap-1">
                  <span aria-hidden>↪</span> Chuyển phòng lúc {formatVnShort(move.at)}
                </p>
              )}
              <div className="flex items-start gap-2">
                <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center">{s.index + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900">{s.room.name || s.room.roomNumber}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${meta.softBadge}`}>{meta.label}</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {formatVnShort(s.checkinAt)} → {formatVnShort(s.checkoutAt)}
                  </p>
                  <p className="text-xs text-slate-700">
                    {s.nights} đêm × {formatVnd(perNight)} = <span className="font-bold">{formatVnd(s.price.subtotal)}</span>
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="px-4 py-3 border-t border-slate-100 space-y-1 text-xs">
        <div className="flex justify-between text-slate-700">
          <span>Giá niêm yết · {plan.totals.nights} đêm</span>
          <span className="font-bold">{formatVnd(plan.totals.subtotal)}</span>
        </div>
        {pp && (
          <>
            {hasServiceFee(pp) && (
              <div className="flex justify-between text-slate-600">
                <span>Phí dịch vụ hệ thống ({formatBps(pp.serviceFeeBps)})</span>
                <span>{formatVnd(pp.serviceFee)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-900 text-sm font-extrabold">
              <span>Khách trả</span>
              <span>{formatVnd(pp.guestTotal)}</span>
            </div>
            <div className="flex justify-between text-emerald-700 font-bold">
              <span>Hoa hồng của bạn ({formatBps(pp.commissionBps)})</span>
              <span>{formatVnd(pp.commission)}</span>
            </div>
          </>
        )}
      </div>

      {(onPick || allowCopy) && (
        <div className="px-4 pb-4 flex flex-col gap-2">
          {onPick && (
            <button
              type="button"
              onClick={() => onPick(plan)}
              className="w-full min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              {pickLabel}
            </button>
          )}
          {allowCopy && (
            <button
              type="button"
              onClick={copy}
              className="w-full min-h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
            >
              📋 Sao chép phương án
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const SplitStayPanel: React.FC<SplitStayPanelProps> = ({
  result,
  loading = false,
  error = null,
  showPartner = false,
  onPick,
  pickLabel = "Gửi yêu cầu với phương án này",
  allowCopy = false,
}) => {
  if (loading) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-6 flex items-center justify-center gap-3 text-sm text-slate-500">
        <Spinner size="md" /> Đang tìm phương án ghép phòng…
      </div>
    );
  }
  if (error) {
    return <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">⚠️ {error}</div>;
  }
  if (!result) return null;

  return (
    <section className="space-y-3" aria-label="Phương án ghép phòng">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm sm:text-base font-extrabold text-slate-900">🔀 Phương án ghép phòng · {branchLabel(result.propertyId)}</h3>
        <span className="text-[11px] text-slate-500">Cùng cơ sở · tối đa 3 phương án · giá theo từng chặng</span>
      </div>
      {result.plans.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-5 text-center text-sm text-slate-600">
          Không tìm được phương án ghép phòng cho khung này. Thử đổi ngày, số đêm hoặc hạng phòng.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {result.plans.map((p) => (
            <PlanCard key={p.rank} plan={p} propertyId={result.propertyId} showPartner={showPartner} onPick={onPick} pickLabel={pickLabel} allowCopy={allowCopy} />
          ))}
        </div>
      )}
    </section>
  );
};
