"use client";
/** JRN-1 small chips shared by the journey list and detail (light theme tones from lib/journeys). */
import React from "react";
import Link from "next/link";
import {
  CHANNEL_LABEL,
  CHANNEL_TONE,
  STATUS_LABEL,
  STATUS_TONE,
  STUCK_REASON_SHORT,
  type JourneyChannel,
  type JourneyStatus,
  type StuckReason,
} from "@/lib/journeys";

const chip = "inline-flex items-center text-[11px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap";

export const ChannelBadge: React.FC<{ channel: JourneyChannel }> = ({ channel }) => (
  <span className={`${chip} ${CHANNEL_TONE[channel] ?? "border-slate-200 bg-slate-100 text-slate-700"}`}>{CHANNEL_LABEL[channel] ?? channel}</span>
);

export const StatusBadge: React.FC<{ status: JourneyStatus }> = ({ status }) => (
  <span className={`${chip} ${STATUS_TONE[status] ?? "border-slate-200 bg-slate-100 text-slate-600"}`}>{STATUS_LABEL[status] ?? status}</span>
);

export const StuckChips: React.FC<{ reasons: readonly StuckReason[] | null | undefined; title?: (r: StuckReason) => string }> = ({ reasons, title }) =>
  reasons && reasons.length ? (
    <>
      {reasons.map((r) => (
        <span key={r} className={`${chip} border-rose-200 bg-rose-50 text-rose-700`} title={title?.(r)}>
          ⚠️ {STUCK_REASON_SHORT[r] ?? r}
        </span>
      ))}
    </>
  ) : null;

/** Shown to staff without journeys.view (the BFF answers 403 anyway). */
export const ManagerOnlyNotice: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center p-6">
    <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6 shadow-sm text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 mx-auto flex items-center justify-center text-2xl">🧭</div>
      <div className="space-y-1.5">
        <h1 className="text-lg font-extrabold text-slate-900">Chỉ quản lý</h1>
        <p className="text-xs sm:text-sm text-slate-600">Tra cứu hành trình đặt phòng chỉ dành cho quản lý. Nếu cần kiểm tra một đơn, hãy báo quản lý.</p>
      </div>
      <div className="pt-1 flex justify-center">
        <Link href="/dashboard" className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors">
          Quay lại Bảng Phòng
        </Link>
      </div>
    </div>
  </div>
);
