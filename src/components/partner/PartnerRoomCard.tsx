"use client";

import React from "react";
import type { PartnerAmounts } from "@/lib/partnerRequests";
import { branchLabel, classMeta } from "@/lib/roomClasses";
import { formatVnd } from "@/lib/splitStayView";
import { PartnerAmountsBlock } from "./PartnerAmounts";

/** One room of the partner availability search, as Booking Core relays it (camelCase, Core-masked for partners). */
export interface PartnerSearchRoom {
  room: { id: string; propertyId?: string; roomNumber: string; name: string; roomClass: string; maxGuests: number; areaSqm: number | null };
  available: boolean;
  reasons: { code: string; message: string }[];
  price: { comboLabel?: string; durationLabel?: string; subtotal: number; partnerPricing?: PartnerAmounts } | null;
}

export const PartnerRoomCard: React.FC<{ item: PartnerSearchRoom; onRequest: (item: PartnerSearchRoom) => void }> = ({ item, onRequest }) => {
  const meta = classMeta(item.room.roomClass);
  const pp = item.price?.partnerPricing;
  const label = item.price?.durationLabel || item.price?.comboLabel;
  return (
    <article className={`rounded-2xl bg-white border shadow-xs overflow-hidden flex flex-col ${meta.cardBorder}`}>
      <header className={`px-4 py-3 border-b flex items-start justify-between gap-2 ${meta.cardHeader}`}>
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-slate-900 truncate">{item.room.name}</h3>
          <p className="text-[11px] text-slate-500">
            {branchLabel(item.room.propertyId)} · tối đa {item.room.maxGuests} khách{item.room.areaSqm ? ` · ${item.room.areaSqm} m²` : ""}
          </p>
        </div>
        <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.softBadge}`}>{meta.label}</span>
      </header>
      <div className="px-4 py-3 flex-1 space-y-2">
        {label && <p className="text-xs font-semibold text-slate-600">{label}</p>}
        {pp ? (
          <PartnerAmountsBlock amounts={pp} />
        ) : (
          <p className="text-sm text-slate-700">
            Giá niêm yết <span className="font-bold">{formatVnd(item.price?.subtotal)}</span>
          </p>
        )}
      </div>
      <div className="px-4 pb-4">
        <button
          type="button"
          disabled={!pp}
          onClick={() => onRequest(item)}
          className="w-full min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          Gửi yêu cầu đặt phòng
        </button>
        {!pp && <p className="mt-1 text-[11px] text-amber-700">Chưa tính được giá đối tác cho phòng này.</p>}
      </div>
    </article>
  );
};
