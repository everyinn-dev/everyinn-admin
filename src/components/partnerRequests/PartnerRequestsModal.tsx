"use client";
/**
 * PTN-5 manager popup "Có yêu cầu đặt phòng từ partner": shows when an open request id has not been seen yet, or
 * when the 15′ / 1h snooze ends with requests still open (rules in src/lib/partnerRequestAlert.ts). Shares the
 * screen with DepositReminderModal through the modal slot — the two never stack. Silent on /partner-requests and the /bookings partner tab.
 * Uses useSearchParams: mount it inside a <Suspense>.
 */
import React, { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { can } from "@/lib/rbac";
import { BOOKING_TYPE_LABEL, STAFF_STATUS_LABEL, STATUS_TONE } from "@/lib/partnerRequests";
import { SEEN_KEY, SNOOZE_KEY, markSeen, parseSeen, parseSnooze, shouldShowPartnerAlert } from "@/lib/partnerRequestAlert";
import { useModalSlot } from "@/lib/useModalSlot";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { usePartnerRequestFeed } from "./usePartnerRequestFeed";
import { vnShort, vnd } from "./format";

const SLOT_ID = "partner-requests";
const SHOWN = 5;

function readStore(): { seen: string[]; snoozedUntil: number | null } {
  try {
    return { seen: parseSeen(localStorage.getItem(SEEN_KEY)), snoozedUntil: parseSnooze(localStorage.getItem(SNOOZE_KEY)) };
  } catch {
    return { seen: [], snoozedUntil: null };
  }
}

function writeStore(seen: string[], snoozedUntil: number | null): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    if (snoozedUntil === null) localStorage.removeItem(SNOOZE_KEY);
    else localStorage.setItem(SNOOZE_KEY, String(snoozedUntil));
  } catch {
    /* private mode: the popup just shows again next time */
  }
}

export const PartnerRequestsModal: React.FC = () => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const role = useAdminStaff()?.role;
  const enabled = can(role, "partner_requests.decide") && pathname !== "/login";
  const feed = usePartnerRequestFeed(enabled);
  const [now, setNow] = useState(() => Date.now());
  const [dismissedAt, setDismissedAt] = useState(0);

  // re-check once a minute so a snooze that runs out between two polls still brings the popup back
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [enabled]);

  const open = useMemo(() => feed?.requests.filter((r) => r.isOpen) ?? [], [feed]);
  const openIds = useMemo(() => open.map((r) => r.id), [open]);
  const onPartnerTab = pathname === "/partner-requests" || (pathname === "/bookings" && searchParams?.get("tab") === "partner");

  const wanted = useMemo(() => {
    if (!enabled || onPartnerTab || openIds.length === 0) return false;
    const { seen, snoozedUntil } = readStore();
    return shouldShowPartnerAlert({ openIds, seenIds: seen, snoozedUntil, now: Math.max(now, dismissedAt) });
    // dismissedAt re-evaluates after a button wrote localStorage
  }, [enabled, onPartnerTab, openIds, now, dismissedAt]);

  const hasSlot = useModalSlot(SLOT_ID, wanted);
  if (!wanted || !hasSlot) return null;

  const close = (snoozeMinutes: number) => {
    const { seen } = readStore();
    const at = Date.now();
    writeStore(markSeen(seen, openIds), at + snoozeMinutes * 60_000);
    setDismissedAt(at);
  };

  const view = (id: string) => {
    close(15); // still open after a look → remind again in 15′
    router.push(`/partner-requests?request=${encodeURIComponent(id)}`);
  };

  const unseen = new Set(openIds.filter((id) => !readStore().seen.includes(id)));
  const sorted = [...open].sort((a, b) => Number(unseen.has(b.id)) - Number(unseen.has(a.id)) || Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  const first = sorted[0];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        <div className="p-5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white flex items-center gap-3 shrink-0">
          <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center text-xl">🤝</div>
          <div>
            <h3 className="text-base font-extrabold tracking-tight">Yêu cầu đặt phòng từ partner</h3>
            <p className="text-xs text-white/85 font-medium">
              {open.length} yêu cầu đang chờ xử lý{unseen.size > 0 ? ` · ${unseen.size} mới` : ""}
            </p>
          </div>
        </div>
        <div className="p-4 space-y-2 overflow-y-auto">
          {sorted.slice(0, SHOWN).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => view(r.id)}
              className="w-full text-left rounded-xl border border-slate-200 hover:border-indigo-300 bg-slate-50 hover:bg-indigo-50/40 p-3 space-y-1 cursor-pointer"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900 truncate">
                  {unseen.has(r.id) && <span className="mr-1 text-[10px] font-extrabold text-white bg-rose-500 rounded px-1 py-px align-middle">MỚI</span>}
                  {r.partner.name ?? `Partner #${r.partner.id}`} · <span className="font-mono text-indigo-700">{r.ref}</span>
                </span>
                <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded border ${STATUS_TONE[r.status]}`}>{STAFF_STATUS_LABEL[r.status]}</span>
              </span>
              <span className="block text-xs text-slate-600">
                {BOOKING_TYPE_LABEL[r.bookingType] ?? r.bookingType} · {vnShort(r.checkinAt)} → {vnShort(r.checkoutAt)} · {r.segments.map((s) => s.room.name).join(" → ")}
              </span>
              <span className="flex justify-between text-[11px]">
                <span className="text-slate-500">👤 {r.guest.name}</span>
                <span className="font-bold text-amber-700">Hạn {vnShort(r.expiresAt)} · {vnd(r.pricing.guestTotal)}</span>
              </span>
            </button>
          ))}
          {sorted.length > SHOWN && <p className="text-center text-xs text-slate-500">và {sorted.length - SHOWN} yêu cầu khác…</p>}
        </div>
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex gap-2">
            <button type="button" onClick={() => close(15)} className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer">
              Nhắc lại sau 15′
            </button>
            <button type="button" onClick={() => close(60)} className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer">
              Sau 1 giờ
            </button>
          </div>
          {first && (
            <button type="button" onClick={() => view(first.id)} className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 cursor-pointer">
              Xem ngay
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
