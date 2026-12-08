"use client";

import React from "react";
import { formatBps, hasServiceFee, type PartnerAmounts } from "@/lib/partnerRequests";
import { formatVnd } from "@/lib/splitStayView";

/**
 * Giá niêm yết → [Phí dịch vụ hệ thống, only when > 0 — PTN-L requests have none] → Khách trả → Hoa hồng của bạn,
 * exactly as Booking Core computed them.
 */
export const PartnerAmountsBlock: React.FC<{ amounts: PartnerAmounts; compact?: boolean }> = ({ amounts, compact = false }) => (
  <dl className={`space-y-1 ${compact ? "text-xs" : "text-xs sm:text-sm"}`}>
    <div className="flex justify-between gap-3 text-slate-600">
      <dt>Giá niêm yết</dt>
      <dd>{formatVnd(amounts.listPrice)}</dd>
    </div>
    {hasServiceFee(amounts) && (
      <div className="flex justify-between gap-3 text-slate-600">
        <dt>Phí dịch vụ hệ thống ({formatBps(amounts.serviceFeeBps)})</dt>
        <dd>{formatVnd(amounts.serviceFee)}</dd>
      </div>
    )}
    <div className={`flex justify-between gap-3 font-extrabold text-slate-900 ${compact ? "text-sm" : "text-base"}`}>
      <dt>Khách trả</dt>
      <dd>{formatVnd(amounts.guestTotal)}</dd>
    </div>
    <div className="flex justify-between gap-3 font-bold text-emerald-700">
      <dt>Hoa hồng của bạn ({formatBps(amounts.commissionBps)})</dt>
      <dd>{formatVnd(amounts.commission)}</dd>
    </div>
  </dl>
);
