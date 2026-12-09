"use client";
/**
 * PTN-3/5 "Nguồn bán" card on the booking detail drawer: partner, request code, segment i/N, the 5% service fee
 * and — managers only — the commission with its status. Direct bookings render nothing. PTN-P: a partner-channel
 * booking (also one the partner held and paid itself — no request code, no service fee) opens with
 * "🤝 Partner: <name> · hoa hồng <amount>".
 */
import React from "react";
import Link from "next/link";
import type { PartnerAttribution, PartnerChip } from "@/types";
import { COMMISSION_STATUS_LABEL, COMMISSION_STATUS_TONE, formatBps, hasServiceFee } from "@/lib/partnerRequests";
import { vnd } from "./format";

const isAttribution = (p: PartnerChip | PartnerAttribution): p is PartnerAttribution => typeof (p as PartnerAttribution).listPrice === "number";

/** PTN-P drawer line: "🤝 Partner: <name> · hoa hồng <amount>" (commission only for managers, only when known). */
export function partnerSummaryLine(partner: PartnerChip | PartnerAttribution, canCommission: boolean): string {
  const name = partner.name ?? `#${partner.partnerId}`;
  const commission = canCommission && isAttribution(partner) ? ` · hoa hồng ${vnd(partner.commission)}` : "";
  return `🤝 Partner: ${name}${commission}`;
}

export const PartnerSourceCard: React.FC<{
  partner?: PartnerChip | PartnerAttribution | null;
  /** booking channel: 'partner' → the "🤝 Partner: … · hoa hồng …" summary line */
  channel?: string | null;
  canCommission: boolean;
  canOpenRequest: boolean;
}> = ({ partner, channel, canCommission, canOpenRequest }) => {
  if (!partner) return null;
  const full = isAttribution(partner) ? partner : null;
  const requestId = full?.requestId ?? null;
  return (
    <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-2 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-indigo-700 uppercase tracking-wider">Nguồn bán</span>
        {requestId && canOpenRequest && (
          <Link href={`/partner-requests?request=${encodeURIComponent(requestId)}`} className="text-[11px] font-bold text-indigo-700 hover:underline">
            Xem yêu cầu →
          </Link>
        )}
      </div>
      <p className="text-sm font-bold text-slate-900">
        {channel === "partner" ? partnerSummaryLine(partner, canCommission) : `🤝 ${partner.name ?? `Partner #${partner.partnerId}`}`}
      </p>
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {partner.requestRef && <span className="px-1.5 py-0.5 rounded border border-indigo-200 bg-white font-mono font-bold text-indigo-700">{partner.requestRef}</span>}
        {partner.segmentCount > 1 && (
          <span className="px-1.5 py-0.5 rounded border border-purple-200 bg-purple-50 font-bold text-purple-700">
            Ghép phòng · chặng {partner.segmentIndex + 1}/{partner.segmentCount}
          </span>
        )}
      </div>
      {full && (
        <table className="w-full text-xs">
          <tbody>
            <tr>
              <td className="py-0.5 text-slate-600">Giá niêm yết</td>
              <td className="py-0.5 text-right font-semibold text-slate-800">{vnd(full.listPrice)}</td>
            </tr>
            {hasServiceFee(full) && (
              <tr>
                <td className="py-0.5 text-slate-600">Phí dịch vụ hệ thống ({formatBps(full.serviceFeeBps)})</td>
                <td className="py-0.5 text-right font-semibold text-slate-800">{vnd(full.serviceFee)}</td>
              </tr>
            )}
            <tr>
              <td className="py-0.5 font-bold text-slate-800">Khách trả</td>
              <td className="py-0.5 text-right font-bold text-emerald-700">{vnd(full.guestTotal)}</td>
            </tr>
            {canCommission && (
              <tr className="border-t border-indigo-100">
                <td className="pt-1 text-indigo-700">Hoa hồng partner ({formatBps(full.commissionBps)})</td>
                <td className={`pt-1 text-right font-bold ${COMMISSION_STATUS_TONE[full.commissionStatus]}`}>
                  {vnd(full.commission)} · {COMMISSION_STATUS_LABEL[full.commissionStatus]}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
};
