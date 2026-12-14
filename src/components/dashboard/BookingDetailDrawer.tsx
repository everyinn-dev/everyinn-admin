"use client";

import { DoorCodeCard } from "@/components/agent/DoorCodeCard";
import React, { useState, useEffect } from "react";
import { GanttBookingItem } from "@/types";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { BookingEditForm } from "./BookingEditForm";
import { useToast } from "../ui/Toast";
import { apiFetch } from "@/lib/apiClient";
import { notifyDataChanged } from "@/lib/syncEvents";
import { CancelBookingPanel } from "@/components/bookings/cancel/CancelBookingPanel";
import { ClosedBookingBanner } from "@/components/bookings/cancel/ClosedBookingBanner";
import { ChargesSection } from "@/components/bookings/charges/ChargesSection";
import { LedgerSection, type LedgerIntent } from "@/components/bookings/ledger/LedgerSection";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { PartnerBadge } from "@/components/partnerRequests/PartnerBadge";
import { PartnerMoneyCard } from "@/components/partnerRequests/PartnerMoneyCard";
import { PartnerSourceCard } from "@/components/partnerRequests/PartnerSourceCard";
import { HousekeeperAssignCard } from "@/components/housekeeping/HousekeeperAssignCard";
import { can } from "@/lib/rbac";
import { LEGACY_PARTNER_REQUESTS_NAV } from "@/lib/adminNav";
import { journeyHref } from "@/lib/journeys";
import Link from "next/link";
import { balanceOf } from "@/lib/ledger";
import { bookingRowToItem, canCloseBooking, isClosedBooking, isVersionConflict, netReceivedOf, type BffError } from "@/lib/bookingClosure";
import type { Booking, ClosureReasonCode } from "@/types";

/** Overlay a fresh row on the current item without wiping fields the row does not carry. */
function mergeFresh(current: GanttBookingItem, row: Booking): GanttBookingItem {
  const fresh = bookingRowToItem(row) as unknown as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(fresh)) if (v !== undefined) merged[k] = v;
  return merged as unknown as GanttBookingItem;
}

/** Overlay a prop snapshot on the current item: only fields the snapshot actually carries replace ours. */
function mergeSnapshot(current: GanttBookingItem, snapshot: GanttBookingItem): GanttBookingItem {
  const merged: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(snapshot)) if (v !== undefined) merged[k] = v;
  return merged as unknown as GanttBookingItem;
}

interface BookingDetailDrawerProps {
  booking: GanttBookingItem | null;
  onClose: () => void;
  onBookingCancelled?: () => void;
  onBookingUpdated?: (updatedBooking: GanttBookingItem) => void;
}

export const BookingDetailDrawer: React.FC<BookingDetailDrawerProps> = ({
  booking,
  onClose,
  onBookingCancelled,
  onBookingUpdated,
}) => {
  const toast = useToast();
  const [currentBooking, setCurrentBooking] = useState<GanttBookingItem | null>(booking);
  const [mode, setMode] = useState<"view" | "edit">("view");

  // +1h Checkout state

  // Cancel state (one flow: cancel with a reason; "No-show" is one of the reasons)
  const [showConfirmCancel, setShowConfirmCancel] = useState(false);
  const [cancelInitialReason, setCancelInitialReason] = useState<ClosureReasonCode | undefined>(undefined);

  // Ledger ("Sổ thu tiền"): payment / refund / adjustment / reversal with method + when the money moved.
  const staffIdentity = useAdminStaff();
  const staffRole = staffIdentity?.role;
  const isManager = staffRole === "manager";
  const [ledgerIntent, setLedgerIntent] = useState<LedgerIntent | null>(null);

  // Reminder state
  const [markingReminder, setMarkingReminder] = useState(false);

  // Loyalty sync retry state (A-W8)
  const [retryingSync, setRetryingSync] = useState(false);

  // Synchronize prop updates. The snapshot handed in by the Gantt / list / daily roster can carry fewer fields than
  // the full booking (the roster has no paid / refunded amounts), so for the SAME booking we overlay what the
  // snapshot has onto what we already hold instead of replacing it — otherwise the fresh row we loaded on open
  // (see below) would be wiped by the stale snapshot and money fields would read 0 ("Chưa thu tiền").
  const shownIdRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!booking) {
      shownIdRef.current = null;
      setCurrentBooking(null);
      return;
    }
    const isNewBooking = shownIdRef.current !== booking.id;
    shownIdRef.current = booking.id;
    setCurrentBooking((cur) => {
      if (!cur || cur.id !== booking.id) return booking;
      // Never go back to an older version of the same booking.
      if ((cur.version || cur.modNo || 0) > (booking.version || booking.modNo || 0)) return cur;
      return mergeSnapshot(cur, booking);
    });
    if (isNewBooking) {
      setMode("view");
      setShowConfirmCancel(false);
      setLedgerIntent(null);
    }
  }, [booking]);

  // The list / Gantt snapshot may be stale (cancelled in another tab or by a colleague): always load the
  // latest state when a booking is opened, so every action below is gated on the real status.
  const openedId = booking?.id;
  useEffect(() => {
    if (!openedId) return;
    let alive = true;
    apiFetch(`/api/bookings/${openedId}`)
      .then(async (res) => (res.ok ? ((await res.json()) as { booking?: Booking }) : null))
      .then((data) => {
        if (!alive || !data?.booking) return;
        setCurrentBooking((cur) => (cur && cur.id === openedId ? mergeFresh(cur, data.booking!) : cur));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [openedId]);

  if (!currentBooking) return null;

  const checkin = new Date(currentBooking.checkinAt);
  const checkout = new Date(currentBooking.checkoutAt);

  // Money actually received (ledger: received − refunded) — never assumed from totalPrice.
  const actualCashReceived = netReceivedOf(currentBooking);
  const isClosed = isClosedBooking(currentBooking);
  const canClose = canCloseBooking(currentBooking);

  const formatDateTime = (date: Date) => {
    return date.toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  const refetchBooking = async () => {
    if (!currentBooking) return;
    try {
      const res = await apiFetch(`/api/bookings/${currentBooking.id}`);
      if (res.ok) {
        const data = ((await res.json()) as any);
        if (data.booking) {
          const fresh = mergeFresh(currentBooking, data.booking as Booking);
          setCurrentBooking(fresh);
          onBookingUpdated?.(fresh);
        }
      }
      notifyDataChanged("BOOKINGS_CHANGED");
    } catch (err) {
      console.error("Failed to refetch booking:", err);
    }
  };

  /**
   * Core rejected a command. Only VERSION_CONFLICT means "someone else changed it" → reload. Every other code
   * (INVALID_STATE, PAST_CHECKOUT, REFUND_EXCEEDS_RECEIVED, …) carries Core's own Vietnamese reason → show it,
   * and still reload so the buttons reflect the real status.
   * Returns true when the caller should stop silently.
   */
  const handleCommandError = async (status: number, data: BffError, title: string): Promise<boolean> => {
    if (isVersionConflict(status, data)) {
      toast.warning("Dữ liệu đặt phòng đã thay đổi bởi người khác. Đã tải lại dữ liệu mới nhất.", "Xung đột dữ liệu");
      await refetchBooking();
      return true;
    }
    toast.error(data.error || "Thao tác không thành công.", title);
    if (status === 409) await refetchBooking();
    return false;
  };

  const handleRetryLoyaltySync = async () => {
    if (!currentBooking) return;
    try {
      setRetryingSync(true);
      const res = await apiFetch(`/api/bookings/${currentBooking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry_loyalty_sync" }),
      });
      const data = ((await res.json()) as any);
      if (!res.ok) {
        throw new Error(data.error || "Không thể kích hoạt đồng bộ điểm thành viên.");
      }
      toast.success("Đã đồng bộ điểm thành viên thành công!", "Tích lũy thành viên");
      const updated: GanttBookingItem = {
        ...currentBooking,
        loyaltySyncStatus: "synced",
      };
      setCurrentBooking(updated);
      onBookingUpdated?.(updated);
      notifyDataChanged("BOOKINGS_CHANGED");
    } catch (err: any) {
      toast.error(err.message || "Lỗi đồng bộ điểm thành viên.", "Lỗi");
    } finally {
      setRetryingSync(false);
    }
  };

  /** A stay charge was added or voided: show the booking as Core now has it (new total, new amount due, new times). */
  const handleChargesChanged = ({ booking: row, message }: { booking: Record<string, unknown>; message: string }) => {
    toast.success(message, "Phụ phí");
    const updated = mergeFresh(currentBooking, row as unknown as Booking);
    setCurrentBooking(updated);
    onBookingUpdated?.(updated);
    notifyDataChanged("BOOKINGS_CHANGED");
  };

  const handleEditSuccess = (updatedData: any) => {
    const updated: GanttBookingItem = {
      ...currentBooking,
      roomId: updatedData.room_id || currentBooking.roomId,
      bookingType: updatedData.booking_type || currentBooking.bookingType,
      checkinAt: updatedData.checkin_at || currentBooking.checkinAt,
      checkoutAt: updatedData.checkout_at || currentBooking.checkoutAt,
      totalPrice: updatedData.total_price ?? currentBooking.totalPrice,
      basePrice: updatedData.base_price ?? currentBooking.basePrice,
      discountAmount: updatedData.discount_amount ?? currentBooking.discountAmount,
      promotionName: updatedData.promotion_name !== undefined ? updatedData.promotion_name : currentBooking.promotionName,
      holidaySurcharge: updatedData.holiday_surcharge ?? currentBooking.holidaySurcharge,
      extraGuestFee: updatedData.extra_guest_fee ?? currentBooking.extraGuestFee,
      extraFee: updatedData.extra_fee ?? currentBooking.extraFee,
      incidentalFee: updatedData.incidental_fee ?? (updatedData as any).incidentalFee ?? currentBooking.incidentalFee,
      incidentalReason: updatedData.incidental_reason ?? (updatedData as any).incidentalReason ?? currentBooking.incidentalReason,
      remainingAmount: updatedData.remaining_amount ?? currentBooking.remainingAmount,
      depositStatus: updatedData.deposit_status ?? currentBooking.depositStatus,
      paidAmount: updatedData.paid_amount ?? currentBooking.paidAmount,
      note: updatedData.note !== undefined ? updatedData.note : currentBooking.note,
      closingNote: updatedData.closing_note !== undefined ? updatedData.closing_note : currentBooking.closingNote,
      modNo: updatedData.mod_no !== undefined ? updatedData.mod_no : (currentBooking.modNo || 0) + 1,
      version: updatedData.version ?? updatedData.mod_no ?? currentBooking.version,
      updatedAt: updatedData.updated_at || new Date().toISOString(),
      updatedByStaffName: updatedData.updated_by_staff_name || currentBooking.updatedByStaffName,
    };
    setCurrentBooking(updated);
    setMode("view");
    toast.success(`Đã cập nhật đơn đặt phòng #${currentBooking.id} thành công!`, "Lưu thành công");
    // B6: the new value vs the money already received → offer to collect the difference or refund what is held over.
    const bal = balanceOf({ totalPrice: updated.totalPrice, paidAmount: updated.paidAmount, refundAmount: updated.refundAmount, status: updated.status });
    if (bal.overpaid > 0) {
      setLedgerIntent({ action: "refund", amount: bal.overpaid, reason: "Hoàn chênh lệch sau khi sửa đơn" });
      toast.warning(`Giá trị đơn giảm — đang giữ thừa ${bal.overpaid.toLocaleString("vi-VN")} đ của khách. Ghi hoàn tiền nếu đã trả lại khách.`, "Chênh lệch sau khi sửa");
    } else if (bal.due > 0 && (updated.paidAmount ?? 0) > 0) {
      setLedgerIntent({ action: "payment", amount: bal.due });
    }
    onBookingUpdated?.(updated);
    notifyDataChanged("BOOKINGS_CHANGED");
  };

  /** The cancel panel succeeded: show the closed state in place (read-only) instead of closing the drawer. */
  const handleBookingClosed = ({ booking: row, message }: { booking: Record<string, unknown>; message: string }) => {
    toast.success(message, "Đã huỷ đặt phòng");
    const updated = mergeFresh(currentBooking, row as unknown as Booking);
    setCurrentBooking(updated);
    setShowConfirmCancel(false);
    setMode("view");
    onBookingUpdated?.(updated);
    onBookingCancelled?.();
    notifyDataChanged("BOOKINGS_CHANGED");
  };

  const handleLedgerChanged = ({ booking: row, message }: { booking: Record<string, unknown> | null; message: string }) => {
    toast.success(message, "Sổ thu tiền");
    if (!row) return;
    const updated = mergeFresh(currentBooking, row as unknown as Booking);
    setCurrentBooking(updated);
    onBookingUpdated?.(updated);
    notifyDataChanged("BOOKINGS_CHANGED");
  };

  const handleMarkReminderSent = async () => {
    try {
      setMarkingReminder(true);
      const res = await apiFetch(`/api/bookings/${currentBooking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_deposit_reminder_sent",
          expectedVersion: currentBooking.version ?? currentBooking.modNo,
        }),
      });
      const data = (await res.json()) as any;
      if (!res.ok) {
        if (await handleCommandError(res.status, data, "Lỗi nhắc cọc")) return;
        throw new Error(data.error || "Không thể ghi nhận gửi nhắc cọc.");
      }
      toast.success("Đã ghi nhận gửi nhắc cọc cho khách!", "Gửi nhắc thành công");
      const updated: GanttBookingItem = {
        ...currentBooking,
        depositReminderSentAt: data.depositReminderSentAt,
        version: data.booking?.version ?? (currentBooking.version || 0) + 1,
        modNo: data.booking?.mod_no ?? (currentBooking.modNo || 0) + 1,
      };
      setCurrentBooking(updated);
      onBookingUpdated?.(updated);
      notifyDataChanged("BOOKINGS_CHANGED");
    } catch (err: any) {
      toast.error(err.message || "Lỗi ghi nhận gửi nhắc cọc.", "Lỗi");
    } finally {
      setMarkingReminder(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end transition-opacity">
      <div
        className="w-full max-w-md bg-white border-l border-slate-200 shadow-2xl h-full flex flex-col justify-between overflow-y-auto animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-5 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10 shadow-xs">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                #{currentBooking.id}
              </span>
              <Badge status={currentBooking.status} size="sm" />
              {currentBooking.channel === "web" && (
                <span className="text-[11px] font-bold text-sky-800 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">🌐 Khách tự đặt web</span>
              )}
              <PartnerBadge partner={currentBooking.partner} />
              {currentBooking.voucherCode && (
                <span className="text-[11px] font-bold text-purple-800 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">🎟 {currentBooking.voucherCode}</span>
              )}
              {/* JRN-1: manager deep link to the booking journey (steps, errors) */}
              {currentBooking.journeyId && can(staffRole, "journeys.view") && (
                <Link
                  href={journeyHref(currentBooking.journeyId)}
                  className="text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200"
                  title="Xem hành trình đặt phòng"
                >
                  🧭 Hành trình
                </Link>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-1">
              {mode === "edit" ? "Chỉnh sửa Đặt Phòng" : "Chi tiết Đặt Phòng"}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Drawer Body */}
        <div className="p-5 space-y-6 flex-1">
          {mode === "edit" ? (
            <BookingEditForm
              bookingId={currentBooking.id}
              initialBooking={currentBooking}
              onSuccess={handleEditSuccess}
              onCancel={() => setMode("view")}
              isPartner={!!currentBooking.partner}
              onRequestRebook={() => {
                // Booking type / price plan cannot be edited: close the form and open the cancel flow (refund) to re-create.
                setMode("view");
                setCancelInitialReason("staff_error");
                setShowConfirmCancel(true);
              }}
            />
          ) : (
            <>
              {/* Closed booking (cancelled / no-show): read-only state + money trail */}
              {isClosed && <ClosedBookingBanner booking={currentBooking} />}

              {/* Primary action: edit. Charges (+1h, early, late, incidental) live in their own section below. */}
              {!isClosed && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setMode("edit")}
                    className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-xs shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <span>✏️ Chỉnh sửa</span>
                  </button>

                </div>
              )}

              {/* Sổ thu tiền: every money movement; refunds / reversals stay possible after closing. */}
              <LedgerSection
                booking={currentBooking}
                isManager={isManager}
                intent={ledgerIntent}
                onIntentConsumed={() => setLedgerIntent(null)}
                onChanged={handleLedgerChanged}
              />

              {/* Stay charges: +1h / early / late / incidental — one list, one sheet. Read-only once closed or past checkout. */}
              <ChargesSection
                booking={currentBooking}
                readOnly={isClosed}
                onChanged={handleChargesChanged}
                onError={async (status, data) => {
                  if (isVersionConflict(status, data) || status === 409) await refetchBooking();
                }}
              />

              {/* PTN-3 Nguồn bán: partner, YC code, segment, service fee; commission for managers (quản lí only, 13/12) */}
              {can(staffRole, "partner_sales.view") && (
              <PartnerSourceCard
                partner={currentBooking.partner}
                channel={currentBooking.channel}
                canCommission={can(staffRole, "partner_commission.view")}
                canOpenRequest={LEGACY_PARTNER_REQUESTS_NAV && can(staffRole, "partner_requests.view")}
              />
              )}

              {/* PTN-P9 Giá chốt & hoa hồng: the quản lí edits them by hand (absolute VND, reason, history) */}
              {can(staffRole, "partner_money.edit") && currentBooking.channel === "partner" && currentBooking.partner && "guestTotal" in currentBooking.partner && (
                <PartnerMoneyCard
                  bookingId={currentBooking.id}
                  status={currentBooking.status}
                  version={Math.max(currentBooking.version ?? 0, currentBooking.modNo ?? 0) || undefined}
                  agreedTotal={currentBooking.partner.guestTotal}
                  commission={currentBooking.partner.commission}
                  commissionManual={currentBooking.partner.commissionManual === true}
                  onRefetch={refetchBooking}
                />
              )}

              {/* HK-1 Người dọn: staff see the hourly housekeeper; managers assign one */}
              {can(staffRole, "housekeeping.view") && staffIdentity?.housekeepingEnabled === true && (
                <HousekeeperAssignCard
                  bookingId={currentBooking.id}
                  status={currentBooking.status}
                  housekeeper={currentBooking.housekeeper}
                  housekeepingVersion={currentBooking.housekeepingVersion}
                  canManage={can(staffRole, "housekeeping.manage")}
                  onRefetch={refetchBooking}
                  onAssigned={({ housekeeper, housekeepingVersion }) => {
                    const updated: GanttBookingItem = { ...currentBooking, housekeeper, housekeepingVersion };
                    setCurrentBooking(updated);
                    onBookingUpdated?.(updated);
                    notifyDataChanged("BOOKINGS_CHANGED");
                  }}
                />
              )}

              {/* Guest Information Card */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 shadow-xs">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Khách hàng
                </span>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-base font-bold text-slate-900">{currentBooking.guestName}</p>
                    <p className="text-sm font-mono font-bold text-emerald-700 mt-0.5">{currentBooking.phone}</p>
                  </div>
                  <a
                    href={`tel:${currentBooking.phone}`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <span>📞</span>
                    <span>Gọi</span>
                  </a>
                </div>

                {/* Social handles */}
                {(currentBooking.instagram || currentBooking.facebook || currentBooking.zalo) && (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2 text-xs">
                    {currentBooking.instagram && (
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-pink-50 border border-pink-200 text-pink-700 font-bold shadow-xs">
                        <span className="text-xs">📸</span>
                        <span>@{currentBooking.instagram}</span>
                      </div>
                    )}
                    {currentBooking.facebook && (
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-bold shadow-xs">
                        <span className="text-xs font-bold text-blue-600">f</span>
                        <span>{currentBooking.facebook}</span>
                      </div>
                    )}
                    {currentBooking.zalo && (
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 font-bold shadow-xs">
                        <span className="text-xs font-bold text-sky-600">Z</span>
                        <span>{currentBooking.zalo}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Loyalty Sync Status Badge (A-W8) */}
                {currentBooking.loyaltySyncStatus && currentBooking.loyaltySyncStatus !== "not_applicable" && (
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Tích lũy thành viên:</span>
                    <div className="flex items-center gap-2">
                      {currentBooking.loyaltySyncStatus === "synced" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs">
                          <span>✓</span> Đã tích lũy
                        </span>
                      )}
                      {currentBooking.loyaltySyncStatus === "pending" && (
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 shadow-xs">
                            <span>⏳</span> Đang chờ đồng bộ
                          </span>
                          <button
                            type="button"
                            onClick={handleRetryLoyaltySync}
                            disabled={retryingSync}
                            className="text-[11px] font-bold text-amber-700 hover:text-amber-900 underline cursor-pointer disabled:opacity-50"
                          >
                            {retryingSync ? "Đang đồng bộ..." : "Đồng bộ ngay"}
                          </button>
                        </div>
                      )}
                      {currentBooking.loyaltySyncStatus === "failed" && (
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 shadow-xs">
                            <span>⚠️</span> Lỗi đồng bộ
                          </span>
                          <button
                            type="button"
                            onClick={handleRetryLoyaltySync}
                            disabled={retryingSync}
                            className="text-[11px] font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer disabled:opacity-50"
                          >
                            {retryingSync ? "Đang đồng bộ..." : "Thử lại"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Booking Details */}
              <div className="space-y-3">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Lịch đặt & Phòng
                </span>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 shadow-xs">
                    <span className="text-xs text-slate-500 block mb-1 font-medium">Loại hình</span>
                    <Badge type={currentBooking.bookingType} size="sm" />
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 shadow-xs">
                    <span className="text-xs text-slate-500 block mb-1 font-medium">Phòng</span>
                    <span className="font-bold text-slate-800">Phòng {currentBooking.roomId}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Nhận phòng (Check-in):</span>
                    <span className="font-bold text-slate-800">{formatDateTime(checkin)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Trả phòng (Check-out):</span>
                    <span className="font-bold text-slate-800">{formatDateTime(checkout)}</span>
                  </div>
                </div>
              </div>

              {/* Door codes (AI receptionist vault, OD-4) */}
              {!isClosed && (
                <DoorCodeCard bookingId={currentBooking.id} roomId={currentBooking.roomId} checkinAt={currentBooking.checkinAt} checkoutAt={currentBooking.checkoutAt} status={currentBooking.status} />
              )}

              {/* Pricing Info */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-50/80 via-slate-50 to-white border border-emerald-200 space-y-3 shadow-xs">
                <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                  <span>Tổng giá trị đơn phòng:</span>
                  <span className={`text-xs px-2 py-0.5 rounded font-bold ${
                    currentBooking.isDeposit === 1
                      ? currentBooking.depositStatus === "fully_paid"
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                        : "bg-amber-100 text-amber-900 border border-amber-300"
                      : "bg-emerald-100 text-emerald-800 border border-emerald-300"
                  }`}>
                    {isClosed
                      ? `Đã đóng · giữ lại ${actualCashReceived.toLocaleString("vi-VN")}đ`
                      : currentBooking.isDeposit === 1
                        ? currentBooking.depositStatus === "fully_paid"
                          ? "Đã thu đủ 100%"
                          : "Đơn đặt cọc (Chờ thu nốt)"
                        : (currentBooking.remainingAmount ?? 0) > 0
                          ? `Còn phải thu ${(currentBooking.remainingAmount ?? 0).toLocaleString("vi-VN")}đ`
                          : "Đã thu đủ"}
                  </span>
                </div>
                <div className="text-2xl font-extrabold text-emerald-700 font-mono tracking-tight">
                  {Number(currentBooking.totalPrice).toLocaleString("vi-VN")} đ
                </div>

                {/* Owner rule 2026-12-15: Core's own lines — a fixed price is one room-price line + each live charge */}
                {(currentBooking.priceLines?.length ?? 0) > 0 && (
                  <div className="pt-2 border-t border-emerald-200/60 space-y-1 text-xs">
                    {currentBooking.priceLines!.map((l, i) => (
                      <div key={`${l.code}-${i}`} className={`flex justify-between ${l.amount < 0 ? "text-rose-700 font-semibold" : l.code === "base" ? "text-slate-600" : "text-amber-800 font-semibold"}`}>
                        <span>{l.label}:</span>
                        <span className="font-mono font-bold">
                          {l.amount < 0 ? "-" : l.code === "base" ? "" : "+"}
                          {Math.abs(l.amount).toLocaleString("vi-VN")} đ
                        </span>
                      </div>
                    ))}
                    {currentBooking.pricingMode === "fixed" && (
                      <p className="text-[11px] text-slate-500">Giá phòng đã chốt + phát sinh = giá cuối của đơn.</p>
                    )}
                  </div>
                )}

                {/* Itemized 4-part Bill Breakdown (until the full booking with Core's lines is loaded) */}
                {!(currentBooking.priceLines?.length) && currentBooking.basePrice !== undefined && (
                  <div className="pt-2 border-t border-emerald-200/60 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Giá cơ bản ({currentBooking.numGuests || 2} khách):</span>
                      <span className="font-mono font-bold text-slate-900">
                        {Number(currentBooking.basePrice).toLocaleString("vi-VN")} đ
                      </span>
                    </div>
                    {(currentBooking.discountAmount || 0) > 0 && (
                      <div className="flex justify-between text-rose-700 font-semibold">
                        <span>Ưu đãi {currentBooking.promotionName ? `(${currentBooking.promotionName})` : ""}:</span>
                        <span className="font-mono font-bold">
                          -{Number(currentBooking.discountAmount).toLocaleString("vi-VN")} đ
                        </span>
                      </div>
                    )}
                    {(currentBooking.holidaySurcharge || 0) > 0 && (
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span>Phụ thu Ngày Lễ:</span>
                        <span className="font-mono font-bold">
                          +{Number(currentBooking.holidaySurcharge).toLocaleString("vi-VN")} đ
                        </span>
                      </div>
                    )}
                    {(currentBooking.extraFee || 0) > 0 && (
                      <div className="flex justify-between text-amber-800 font-semibold">
                        <span>Phụ phí giờ thêm:</span>
                        <span className="font-mono font-bold">
                          +{Number(currentBooking.extraFee).toLocaleString("vi-VN")} đ
                        </span>
                      </div>
                    )}
                    {(currentBooking.extraGuestFee || 0) > 0 && (
                      <div className="flex justify-between text-indigo-800 font-semibold">
                        <span>Phụ thu khách thứ 3+:</span>
                        <span className="font-mono font-bold">
                          +{Number(currentBooking.extraGuestFee).toLocaleString("vi-VN")} đ
                        </span>
                      </div>
                    )}
                    {((currentBooking.incidentalFee || (currentBooking as any).incidental_fee) || 0) > 0 && (
                      <div className="flex justify-between text-purple-800 font-semibold">
                        <span>
                          Phát sinh {(currentBooking.incidentalReason || (currentBooking as any).incidental_reason) ? `(${(currentBooking.incidentalReason || (currentBooking as any).incidental_reason)})` : ""}:
                        </span>
                        <span className="font-mono font-bold">
                          +{Number(currentBooking.incidentalFee || (currentBooking as any).incidental_fee).toLocaleString("vi-VN")} đ
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Deposit Details Breakdown */}
                {currentBooking.isDeposit === 1 && (
                  <div className="pt-2.5 border-t border-slate-200 space-y-2 text-xs">
                    <div className="flex justify-between items-center text-slate-700">
                      <span className="text-slate-500">Đã thanh toán (Cọc):</span>
                      <span className="font-mono font-bold text-emerald-800">
                        {(currentBooking.paidAmount || currentBooking.depositAmount || 0).toLocaleString("vi-VN")} đ
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-slate-700">
                      <span className="text-slate-500">Số tiền còn thiếu:</span>
                      <span className={`font-mono font-bold ${
                        (currentBooking.remainingAmount || 0) > 0 ? "text-amber-900 font-extrabold" : "text-emerald-700"
                      }`}>
                        {(currentBooking.remainingAmount ?? (currentBooking.totalPrice - (currentBooking.paidAmount || 0))).toLocaleString("vi-VN")} đ
                      </span>
                    </div>

                    {currentBooking.depositDueDate && (
                      <div className="flex justify-between items-center text-slate-700">
                        <span className="text-slate-500">Hạn nộp phần còn lại:</span>
                        <span className="font-bold text-slate-900 font-mono">
                          {new Date(currentBooking.depositDueDate).toLocaleDateString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    )}

                    {/* Reminder Status & Quick Action */}
                    <div className="pt-1.5 border-t border-dashed border-slate-200 flex items-center justify-between text-[11px]">
                      {currentBooking.depositReminderSentAt ? (
                        <span className="text-emerald-800 font-medium flex items-center gap-1">
                          <span>✅</span> Đã gửi nhắc cọc ({new Date(currentBooking.depositReminderSentAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })})
                        </span>
                      ) : currentBooking.depositStatus === "deposit_paid" ? (
                        <button
                          type="button"
                          disabled={markingReminder}
                          onClick={handleMarkReminderSent}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-amber-900 border border-amber-300 font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                        >
                          <span>💬</span>
                          <span>{markingReminder ? "Đang lưu..." : "Đánh dấu đã gửi nhắc cọc"}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>

              {/* Closing Note / Agreement with Guest */}
              {currentBooking.closingNote && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs space-y-1.5 shadow-xs">
                  <div className="flex items-center gap-1.5 text-amber-900 font-bold uppercase tracking-wider text-[10px]">
                    <span>💬</span>
                    <span>Câu chốt với khách</span>
                  </div>
                  <p className="text-amber-950 font-medium italic leading-relaxed bg-white p-2.5 rounded-lg border border-amber-200 shadow-xs">
                    &ldquo;{currentBooking.closingNote}&rdquo;
                  </p>
                </div>
              )}

              {/* Note if any */}
              {currentBooking.note && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1 shadow-xs">
                  <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                    Ghi chú của lễ tân
                  </span>
                  <p className="text-slate-700 leading-relaxed font-medium">{currentBooking.note}</p>
                </div>
              )}

              {/* Control Fields (Audit & Modification Tracking) */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🛡️</span>
                    <span>Thông tin kiểm soát (Control Fields)</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold ${
                      (currentBooking.modNo || 0) > 0
                        ? "bg-amber-100 text-amber-900 border border-amber-300"
                        : "bg-slate-200 text-slate-700 border border-slate-300"
                    }`}
                  >
                    {(currentBooking.modNo || 0) > 0
                      ? `mod_no: ${currentBooking.modNo} (Đã sửa)`
                      : "mod_no: 0 (Bản gốc)"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1 shadow-xs">
                    <span className="text-[10px] text-slate-500 block font-medium">Người & Ngày tạo:</span>
                    <div className="font-bold text-slate-800">
                      {currentBooking.createdByStaffName || "Hệ thống"}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {currentBooking.createdAt ? formatDateTime(new Date(currentBooking.createdAt)) : "-"}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1 shadow-xs">
                    <span className="text-[10px] text-slate-500 block font-medium">Chỉnh sửa cuối:</span>
                    <div className="font-bold text-slate-800">
                      {(currentBooking.modNo || 0) > 0
                        ? currentBooking.updatedByStaffName || "Nhân viên"
                        : "Chưa chỉnh sửa"}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {(currentBooking.modNo || 0) > 0 && currentBooking.updatedAt
                        ? formatDateTime(new Date(currentBooking.updatedAt))
                        : "-"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Unified cancel flow (reason → refund → confirm); "No-show" is one of the reasons */}
              {showConfirmCancel && canClose && (
                <CancelBookingPanel
                  key={cancelInitialReason ?? "pick"}
                  initialReason={cancelInitialReason}
                  booking={currentBooking}
                  onClosed={handleBookingClosed}
                  onError={async (status, data) => {
                    if (isVersionConflict(status, data) || status === 409) await refetchBooking();
                  }}
                  onDismiss={() => {
                    setShowConfirmCancel(false);
                    setCancelInitialReason(undefined);
                  }}
                />
              )}
            </>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {mode === "view" && canClose && !showConfirmCancel && (
              <button
                type="button"
                onClick={() => {
                  setCancelInitialReason(undefined);
                  setShowConfirmCancel(true);
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <span>⛔</span>
                <span>Huỷ đặt phòng / No-show</span>
              </button>
            )}
            {mode === "view" && !isClosed && !canClose && (
              <span className="text-[11px] text-slate-500 italic">Đã qua giờ trả phòng — không thể huỷ.</span>
            )}
          </div>

          <Button variant="secondary" size="sm" onClick={onClose}>
            Đóng bảng
          </Button>
        </div>
      </div>
    </div>
  );
};
