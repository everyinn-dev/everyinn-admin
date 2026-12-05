"use client";

/**
 * PTN-3 "Gửi yêu cầu đặt phòng": one room, or a split-stay plan (segments + propertyId). One Idempotency-Key per
 * dialog open (a double tap or a retry replays instead of creating twice). `expectedGuestTotal` = what the partner
 * saw; Core answers 409 PRICE_CHANGED with the new amounts, which the partner must confirm before sending again.
 */
import React, { useRef, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { BOOKING_TYPE_LABEL, type PartnerAmounts } from "@/lib/partnerRequests";
import { branchLabel, classLabel } from "@/lib/roomClasses";
import { formatVnd, formatVnShort, planSegmentsBody, type SplitStayPlan, type StayBookingType } from "@/lib/splitStayView";
import { PartnerAmountsBlock } from "./PartnerAmounts";
import { newIntentKey } from "./intentKey";

export interface RequestStay {
  bookingType: StayBookingType;
  checkinAt: string;
  checkoutAt: string;
  numGuests: number;
  earlyCheckinHours: number;
  lateCheckoutHours: number;
}

export type RequestDraft =
  | { kind: "room"; room: { id: string; name: string; roomClass: string; propertyId?: string }; stay: RequestStay; amounts: PartnerAmounts }
  | { kind: "split"; propertyId: string; plan: SplitStayPlan; stay: RequestStay; amounts: PartnerAmounts };

/** Mount one per open (`key`): a fresh form and a fresh Idempotency-Key for each "Gửi yêu cầu" intent. */
interface Props {
  draft: RequestDraft;
  onClose: () => void;
  onCreated: (requestId: string) => void;
  /** a room went (ROOM_UNAVAILABLE): the page refreshes its search */
  onStale?: () => void;
  onUnauthorized: () => void;
}

type OtherChannel = "zalo" | "instagram" | "facebook";
const CHANNELS: { value: OtherChannel; label: string; placeholder: string }[] = [
  { value: "zalo", label: "Zalo", placeholder: "Số / tên Zalo" },
  { value: "instagram", label: "Instagram", placeholder: "@tên_instagram" },
  { value: "facebook", label: "Facebook", placeholder: "Link hoặc tên Facebook" },
];

interface Failure {
  code: string;
  message: string;
  newAmounts?: { listTotal: number; guestTotal: number; commission: number };
  duplicate?: { requestId: string; ref: string };
}


export const PartnerRequestDialog: React.FC<Props> = ({ draft, onClose, onCreated, onStale, onUnauthorized }) => {
  const toast = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [channel, setChannel] = useState<OtherChannel>("zalo");
  const [channelValue, setChannelValue] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  // the price the partner is looking at; replaced only when they accept a PRICE_CHANGED
  const [expectedGuestTotal, setExpectedGuestTotal] = useState<number>(draft.amounts.guestTotal);
  const [idempotencyKey] = useState(() => newIntentKey("ptn-req"));
  const nameRef = useRef<HTMLInputElement>(null);

  const submit = async (confirmTotal?: number) => {
    const guestName = name.trim();
    if (!guestName) {
      setFailure({ code: "NAME_REQUIRED", message: "Vui lòng nhập tên khách." });
      nameRef.current?.focus();
      return;
    }
    const total = confirmTotal ?? expectedGuestTotal;
    if (confirmTotal !== undefined) setExpectedGuestTotal(confirmTotal);
    setSubmitting(true);
    setFailure(null);
    const guest: Record<string, string> = { name: guestName };
    if (phone.trim()) guest.phone = phone.trim();
    if (channelValue.trim()) guest[channel] = channelValue.trim();
    const s = draft.stay;
    const body: Record<string, unknown> = {
      checkinAt: s.checkinAt,
      checkoutAt: s.checkoutAt,
      numGuests: s.numGuests,
      earlyCheckinHours: s.earlyCheckinHours,
      lateCheckoutHours: s.lateCheckoutHours,
      guest,
      note: note.trim() || undefined,
      expectedGuestTotal: total,
      ...(draft.kind === "room"
        ? { bookingType: s.bookingType, roomId: draft.room.id }
        : { bookingType: "dayuse", propertyId: draft.propertyId, segments: planSegmentsBody(draft.plan) }),
    };
    try {
      const res = await fetch("/api/partner/booking-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        request?: { id: string; ref: string };
        error?: string;
        code?: string;
        details?: Record<string, unknown>;
      };
      if (res.ok && data.request) {
        toast.success(`Đã gửi yêu cầu ${data.request.ref}. Chủ nhà sẽ duyệt sớm.`, "Gửi yêu cầu thành công");
        onCreated(data.request.id);
        return;
      }
      const code = data.code ?? (res.status === 429 ? "RATE_LIMITED" : "ERROR");
      const message = data.error || "Không gửi được yêu cầu, vui lòng thử lại.";
      const d = data.details ?? {};
      if (code === "PRICE_CHANGED") {
        setFailure({
          code,
          message,
          newAmounts: { listTotal: Number(d.listTotal) || 0, guestTotal: Number(d.guestTotal) || 0, commission: Number(d.commission) || 0 },
        });
      } else if (code === "DUPLICATE_REQUEST") {
        setFailure({ code, message, duplicate: typeof d.requestId === "string" ? { requestId: d.requestId, ref: String(d.ref ?? "") } : undefined });
      } else {
        setFailure({ code, message });
        if (code === "ROOM_UNAVAILABLE" || code === "AVAILABILITY_CHANGED") onStale?.();
      }
    } catch {
      setFailure({ code: "NETWORK", message: "Lỗi kết nối — bấm Gửi lại, yêu cầu sẽ không bị tạo trùng." });
    } finally {
      setSubmitting(false);
    }
  };

  const s = draft.stay;
  const branch = branchLabel(draft.kind === "room" ? draft.room.propertyId : draft.propertyId);
  const channelMeta = CHANNELS.find((c) => c.value === channel)!;
  const priceChanged = failure?.code === "PRICE_CHANGED" ? failure.newAmounts : undefined;

  return (
    <Modal isOpen onClose={submitting ? () => {} : onClose} title="Gửi yêu cầu đặt phòng" maxWidth="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitting) submit();
        }}
      >
        {/* what is being requested */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">
            {BOOKING_TYPE_LABEL[s.bookingType]} · {branch} · {s.numGuests} khách
          </p>
          {draft.kind === "room" ? (
            <p className="text-sm font-bold text-slate-900">
              {draft.room.name} <span className="font-semibold text-slate-500">({classLabel(draft.room.roomClass)})</span>
            </p>
          ) : (
            <ol className="text-sm text-slate-800 space-y-0.5">
              {draft.plan.segments.map((seg) => (
                <li key={seg.index}>
                  <span className="font-bold">
                    {seg.index + 1}. {seg.room.name || seg.room.roomNumber}
                  </span>{" "}
                  <span className="text-slate-500">({classLabel(seg.room.roomClass)})</span> · {formatVnShort(seg.checkinAt)} → {formatVnShort(seg.checkoutAt)}
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-slate-600">
            Nhận {formatVnShort(s.checkinAt)} → Trả {formatVnShort(s.checkoutAt)}
          </p>
          <div className="pt-2 border-t border-slate-200">
            <PartnerAmountsBlock amounts={draft.amounts} compact />
          </div>
        </div>

        <Input ref={nameRef} label="Tên khách" required value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" placeholder="Họ tên khách lưu trú" />
        <Input
          label="Số điện thoại khách (tuỳ chọn)"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          maxLength={20}
          autoComplete="off"
          placeholder="09xx xxx xxx"
        />
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700 tracking-wide uppercase">Hoặc liên hệ khác của khách</label>
          <div className="flex gap-2">
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as OtherChannel)}
              className="rounded-xl bg-white border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              aria-label="Kênh liên hệ"
            >
              {CHANNELS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              value={channelValue}
              onChange={(e) => setChannelValue(e.target.value)}
              maxLength={100}
              autoComplete="off"
              placeholder={channelMeta.placeholder}
              aria-label={`${channelMeta.label} của khách`}
              className="flex-1 min-w-0 rounded-xl bg-white border border-slate-300 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
          <p className="text-[11px] text-slate-500">Cần ít nhất SĐT hoặc một kênh Zalo / Instagram / Facebook để chủ nhà liên hệ khách.</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ptn-note" className="block text-xs font-bold text-slate-700 tracking-wide uppercase">
            Ghi chú (tuỳ chọn)
          </label>
          <textarea
            id="ptn-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Giờ đến dự kiến, yêu cầu đặc biệt…"
            className="w-full rounded-xl bg-white border border-slate-300 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>

        {failure && !priceChanged && (
          <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold space-y-1">
            <p>⚠️ {failure.message}</p>
            {failure.duplicate && (
              <Link href={`/partner/requests?request=${encodeURIComponent(failure.duplicate.requestId)}`} className="inline-block text-xs font-bold text-rose-900 underline">
                Xem yêu cầu {failure.duplicate.ref}
              </Link>
            )}
            {(failure.code === "ROOM_UNAVAILABLE" || failure.code === "AVAILABILITY_CHANGED") && <p className="text-xs font-medium">Danh sách phòng đã được làm mới — vui lòng chọn phòng khác.</p>}
          </div>
        )}

        {priceChanged && (
          <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm space-y-2">
            <p className="font-bold">💱 {failure?.message}</p>
            <dl className="text-xs space-y-0.5">
              <div className="flex justify-between">
                <dt>Giá niêm yết mới</dt>
                <dd>{formatVnd(priceChanged.listTotal)}</dd>
              </div>
              <div className="flex justify-between font-extrabold text-sm">
                <dt>Khách trả mới</dt>
                <dd>
                  <span className="line-through text-amber-700/70 font-semibold mr-1.5">{formatVnd(expectedGuestTotal)}</span>
                  {formatVnd(priceChanged.guestTotal)}
                </dd>
              </div>
              <div className="flex justify-between text-emerald-800 font-bold">
                <dt>Hoa hồng của bạn</dt>
                <dd>{formatVnd(priceChanged.commission)}</dd>
              </div>
            </dl>
            <Button type="button" variant="primary" size="sm" isLoading={submitting} onClick={() => submit(priceChanged.guestTotal)} className="w-full">
              Đồng ý giá mới và gửi yêu cầu
            </Button>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
          {!priceChanged && (
            <Button type="submit" variant="primary" isLoading={submitting}>
              {failure?.code === "NETWORK" ? "Gửi lại" : "Gửi yêu cầu đặt phòng"}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
};
