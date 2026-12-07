"use client";

/**
 * PTN-3 one request of mine (`?request=<id>`): timeline gửi → đang xử lý → kết quả, what the owner changed, the
 * reject reason, the bookings it created with their commission state, "Huỷ yêu cầu" (open only, inline confirm,
 * expectedVersion + Idempotency-Key) and "Gửi lại" (closed without bookings → the landing partner page `/doi-tac`,
 * PTN-L, with the same criteria in the query string).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import type { BookingStatus } from "@/types";
import {
  BOOKING_TYPE_LABEL,
  COMMISSION_STATUS_LABEL,
  COMMISSION_STATUS_TONE,
  PARTNER_STATUS_LABEL,
  STATUS_TONE,
  editsSummary,
  holdStateLabel,
  type BookingRequest,
  type BookingRequestEnvelope,
} from "@/lib/partnerRequests";
import { branchLabel, classLabel } from "@/lib/roomClasses";
import { formatVnLong, formatVnShort, formatVnd } from "@/lib/splitStayView";
import { prefillFromRequest, prefillToQuery, requestTimeline } from "@/lib/partnerPortalView";
import { PartnerAmountsBlock } from "./PartnerAmounts";
import { newIntentKey } from "./intentKey";
import { usePartnerPortal } from "./PartnerShell";

interface Props {
  requestId: string;
  /** the list's updatedAt for this id — a newer value re-reads the detail */
  listUpdatedAt?: string;
  onClose: () => void;
  onLoaded: (r: BookingRequest) => void;
  onChanged: () => void;
  onUnauthorized: () => void;
}

const TONE_DOT: Record<string, string> = {
  emerald: "bg-emerald-500",
  sky: "bg-sky-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
  slate: "bg-slate-400",
};

const contactOf = (g: BookingRequest["guest"]) =>
  [g.phone ? `SĐT ${g.phone}` : null, g.zalo ? `Zalo ${g.zalo}` : null, g.instagram ? `IG ${g.instagram}` : null, g.facebook ? `FB ${g.facebook}` : null].filter(Boolean).join(" · ");

export const PartnerRequestDetailDrawer: React.FC<Props> = ({ requestId, listUpdatedAt, onClose, onLoaded, onChanged, onUnauthorized }) => {
  const toast = useToast();
  const { bookingUrl } = usePartnerPortal();
  const [req, setReq] = useState<BookingRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancelKeyRef = useRef<string>("");

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch(`/api/partner/booking-requests/${encodeURIComponent(requestId)}`, { cache: "no-store", signal });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as BookingRequestEnvelope & { error?: string };
        if (signal?.aborted) return;
        if (!res.ok || !data.request) {
          setError(res.status === 404 ? "Không tìm thấy yêu cầu này." : data.error || "Không tải được yêu cầu.");
          return;
        }
        setError(null);
        setReq(data.request);
        onLoaded(data.request);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") setError("Lỗi kết nối khi tải yêu cầu.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [requestId, onLoaded, onUnauthorized],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [load, listUpdatedAt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const cancel = async () => {
    if (!req) return;
    // one key per "Huỷ yêu cầu" confirmation: a retry after a network error replays instead of failing
    if (!cancelKeyRef.current) cancelKeyRef.current = newIntentKey("ptn-cancel");
    setCancelling(true);
    try {
      const res = await fetch(`/api/partner/booking-requests/${encodeURIComponent(req.id)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": cancelKeyRef.current },
        body: JSON.stringify({ expectedVersion: req.version }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as BookingRequestEnvelope & { error?: string; code?: string };
      if (res.ok && data.request) {
        toast.success(`Đã huỷ yêu cầu ${data.request.ref}.`);
        setReq(data.request);
        onLoaded(data.request);
        setConfirmCancel(false);
        cancelKeyRef.current = "";
        onChanged();
        return;
      }
      if (res.status === 409) {
        toast.warning(data.error || "Yêu cầu vừa được chủ nhà cập nhật — đã tải lại.");
        cancelKeyRef.current = "";
        setConfirmCancel(false);
        await load();
        onChanged();
        return;
      }
      toast.error(data.error || "Không huỷ được yêu cầu, vui lòng thử lại.");
    } catch {
      toast.error("Lỗi kết nối — bấm huỷ lại, thao tác sẽ không bị lặp.");
    } finally {
      setCancelling(false);
    }
  };

  const resend = () => {
    if (!req) return;
    window.open(`${bookingUrl}?${prefillToQuery(prefillFromRequest(req))}`, "_blank", "noopener,noreferrer");
  };

  const edits = req ? editsSummary(req) : [];
  const hold = req ? holdStateLabel(req.hold) : null;
  const timeline = req ? requestTimeline(req) : [];
  const canResend = req && (req.status === "rejected" || req.status === "expired" || req.status === "cancelled");

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Chi tiết yêu cầu">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-slate-900/30 cursor-default" />
      <aside className="relative w-full sm:max-w-lg h-full bg-white shadow-2xl flex flex-col">
        <header className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Yêu cầu đặt phòng</p>
            <h2 className="text-base font-extrabold text-slate-900 truncate">{req?.ref ?? "…"}</h2>
            {req && <span className={`mt-1 inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border ${STATUS_TONE[req.status]}`}>{PARTNER_STATUS_LABEL[req.status]}</span>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 shrink-0 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 font-bold cursor-pointer"
            aria-label="Đóng chi tiết"
          >
            ✕
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {loading && !req ? (
            <div className="h-40 flex items-center justify-center">
              <Spinner size="lg" />
            </div>
          ) : error && !req ? (
            <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">⚠️ {error}</p>
          ) : req ? (
            <>
              {/* timeline */}
              <ol className="space-y-3" aria-label="Tiến trình">
                {timeline.map((s) => (
                  <li key={s.key} className="flex gap-3">
                    <span
                      className={`mt-1 h-3 w-3 shrink-0 rounded-full ${s.state === "todo" ? "bg-slate-200" : TONE_DOT[s.tone]} ${s.state === "current" ? "ring-4 ring-sky-100" : ""}`}
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className={`text-sm font-bold ${s.state === "todo" ? "text-slate-400" : "text-slate-900"}`}>{s.label}</p>
                      {(s.at || s.by) && (
                        <p className="text-xs text-slate-500">
                          {s.at ? formatVnLong(s.at) : ""}
                          {s.at && s.by ? " · " : ""}
                          {s.by ?? ""}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>

              {req.status === "rejected" && req.decision && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-900">
                  <p className="font-bold">Lý do từ chối: {req.decision.rejectLabel ?? "—"}</p>
                  {req.decision.rejectReason && <p className="mt-0.5">{req.decision.rejectReason}</p>}
                </div>
              )}

              {req.isOpen && (
                <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  ⏳ Hạn xử lý: {formatVnLong(req.expiresAt)} — quá hạn yêu cầu tự đóng.
                </p>
              )}

              {hold && (
                <p
                  className={`text-xs font-semibold rounded-lg px-3 py-2 border ${
                    hold.active ? "text-emerald-800 bg-emerald-50 border-emerald-200" : "text-slate-600 bg-slate-50 border-slate-200"
                  }`}
                >
                  {hold.text}
                </p>
              )}

              {edits.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
                  <p className="font-bold">✏️ Chủ nhà đã chỉnh so với bản bạn gửi</p>
                  <ul className="mt-1 list-disc pl-5 text-xs space-y-0.5">
                    {edits.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* stay */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide">Lưu trú</h3>
                <p className="text-sm text-slate-800">
                  {BOOKING_TYPE_LABEL[req.bookingType]} · {branchLabel(req.propertyId)} · {req.numGuests} khách
                </p>
                <p className="text-sm text-slate-700">
                  Nhận {formatVnShort(req.checkinAt)} → Trả {formatVnShort(req.checkoutAt)}
                </p>
                <ol className="space-y-1.5">
                  {req.segments.map((s) => (
                    <li key={s.index} className="text-sm rounded-lg border border-slate-200 px-3 py-2">
                      <span className="font-bold text-slate-900">
                        {req.isSplit ? `${s.index + 1}. ` : ""}
                        {s.room.name}
                      </span>{" "}
                      <span className="text-slate-500">({classLabel(s.room.roomClass)})</span>
                      {req.isSplit && (
                        <span className="block text-xs text-slate-600">
                          {formatVnShort(s.checkinAt)} → {formatVnShort(s.checkoutAt)}
                          {s.nights > 0 ? ` · ${s.nights} đêm` : ""} · {formatVnd(s.price.subtotal)}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </section>

              <section className="space-y-1">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide">Khách</h3>
                <p className="text-sm font-bold text-slate-900">{req.guest.name}</p>
                {contactOf(req.guest) && <p className="text-xs text-slate-600">{contactOf(req.guest)}</p>}
                {req.note && <p className="text-xs text-slate-600">📝 {req.note}</p>}
              </section>

              <section className="rounded-xl border border-slate-200 p-3">
                <PartnerAmountsBlock amounts={req.pricing} compact />
              </section>

              {req.bookings && req.bookings.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide">Đơn đã tạo</h3>
                  <ul className="space-y-2">
                    {req.bookings.map((b) => (
                      <li key={b.id} className="rounded-xl border border-slate-200 p-3 text-sm space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <code className="text-xs font-bold text-slate-900">{b.id}</code>
                          <Badge status={b.status as BookingStatus} size="sm" />
                        </div>
                        <p className="text-slate-700">
                          {b.roomName ?? b.roomNumber ?? b.roomId} <span className="text-slate-500">({classLabel(b.roomClass)})</span>
                        </p>
                        <p className="text-xs text-slate-600">
                          {formatVnShort(b.checkinAt)} → {formatVnShort(b.checkoutAt)}
                        </p>
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600">Tổng đơn {formatVnd(b.totalPrice)}</span>
                          <span className={`font-bold ${COMMISSION_STATUS_TONE[b.commissionStatus]}`}>
                            Hoa hồng {formatVnd(b.commission)} · {COMMISSION_STATUS_LABEL[b.commissionStatus]}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {req.commissionSummary && (req.commissionSummary.provisional > 0 || req.commissionSummary.earned > 0 || req.commissionSummary.void > 0) && (
                <section className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm space-y-1">
                  <h3 className="font-bold text-emerald-900">Hoa hồng của bạn</h3>
                  <dl className="text-xs space-y-0.5">
                    <div className="flex justify-between text-emerald-800">
                      <dt>Đủ điều kiện</dt>
                      <dd className="font-bold">{formatVnd(req.commissionSummary.earned)}</dd>
                    </div>
                    <div className="flex justify-between text-amber-800">
                      <dt>Tạm tính (chờ khách hoàn tất lưu trú)</dt>
                      <dd className="font-bold">{formatVnd(req.commissionSummary.provisional)}</dd>
                    </div>
                    {req.commissionSummary.void > 0 && (
                      <div className="flex justify-between text-slate-500">
                        <dt>Không tính (đơn huỷ / no-show)</dt>
                        <dd>{formatVnd(req.commissionSummary.void)}</dd>
                      </div>
                    )}
                  </dl>
                </section>
              )}

              <p className="text-[11px] text-slate-400">Gửi lúc {formatVnLong(req.createdAt)} · cập nhật {formatVnLong(req.updatedAt)}</p>
            </>
          ) : null}
        </div>

        {req && (req.isOpen || canResend) && (
          <footer className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white space-y-2">
            {req.isOpen &&
              (confirmCancel ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 space-y-2">
                  <p className="text-sm font-bold text-rose-900">Huỷ yêu cầu {req.ref}? Chủ nhà sẽ không xử lý yêu cầu này nữa.</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={cancel}
                      disabled={cancelling}
                      className="flex-1 min-h-10 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {cancelling ? "Đang huỷ…" : "Huỷ yêu cầu"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      disabled={cancelling}
                      className="flex-1 min-h-10 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 cursor-pointer"
                    >
                      Thôi
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                  className="w-full min-h-11 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-sm font-bold cursor-pointer"
                >
                  Huỷ yêu cầu
                </button>
              ))}
            {canResend && (
              <button
                type="button"
                onClick={resend}
                className="w-full min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
              >
                ↻ Đặt lại trên trang đặt phòng ↗
              </button>
            )}
          </footer>
        )}
      </aside>
    </div>
  );
};
