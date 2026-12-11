"use client";
/**
 * PTN-5 manager edits of an open partner request (inside PartnerRequestReviewDrawer). Every editor hands a partial
 * body to `onSave`; the drawer adds `expectedVersion` + Idempotency-Key and PATCHes. Booking Core re-prices.
 */
import React, { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { classLabel } from "@/lib/roomClasses";
import type { BookingRequest } from "@/lib/partnerRequests";
import { TIME_SLOTS_30MIN } from "@/lib/timelineUtils";
import { vnDateOf, vnDateTime } from "@/lib/vnTime";
import { readFailure, vnd, vnShort } from "./format";

type Body = Record<string, unknown>;
export type SaveFn = (body: Body) => Promise<boolean>;

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-100";
const labelCls = "block text-[11px] font-bold text-slate-500 mb-1";

const EditorShell: React.FC<{ title: string; busy: boolean; onCancel: () => void; onSave: () => void; saveLabel?: string; children: React.ReactNode }> = ({
  title,
  busy,
  onCancel,
  onSave,
  saveLabel = "Lưu thay đổi",
  children,
}) => (
  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-3">
    <p className="text-xs font-bold text-emerald-800">{title}</p>
    {children}
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCancel} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer">
        Huỷ
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={busy}
        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
      >
        {busy ? "Đang lưu…" : saveLabel}
      </button>
    </div>
  </div>
);

/** Guest name / contacts, number of guests, note. */
export const GuestEditor: React.FC<{ request: BookingRequest; busy: boolean; onSave: SaveFn; onDone: () => void; onError: (m: string) => void }> = ({
  request,
  busy,
  onSave,
  onDone,
  onError,
}) => {
  const [g, setG] = useState({
    name: request.guest.name ?? "",
    phone: request.guest.phone ?? "",
    instagram: request.guest.instagram ?? "",
    facebook: request.guest.facebook ?? "",
    zalo: request.guest.zalo ?? "",
  });
  const [numGuests, setNumGuests] = useState(request.numGuests);
  const [note, setNote] = useState(request.note ?? "");
  const field = (k: keyof typeof g, label: string, placeholder = "") => (
    <div>
      <label className={labelCls}>{label}</label>
      <input className={inputCls} value={g[k]} placeholder={placeholder} disabled={busy} onChange={(e) => setG((p) => ({ ...p, [k]: e.target.value }))} />
    </div>
  );
  const save = async () => {
    if (!g.name.trim()) return onError("Vui lòng nhập tên khách.");
    if (await onSave({ guest: g, numGuests, note })) onDone();
  };
  return (
    <EditorShell title="Sửa thông tin khách" busy={busy} onCancel={onDone} onSave={save}>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">{field("name", "Tên khách *")}</div>
        {field("phone", "Số điện thoại")}
        <div>
          <label className={labelCls}>Số khách</label>
          <input type="number" min={1} max={20} className={inputCls} value={numGuests} disabled={busy} onChange={(e) => setNumGuests(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
        </div>
        {field("zalo", "Zalo")}
        {field("instagram", "Instagram")}
        <div className="col-span-2">{field("facebook", "Facebook")}</div>
        <div className="col-span-2">
          <label className={labelCls}>Ghi chú</label>
          <textarea className={inputCls} rows={2} maxLength={1000} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
    </EditorShell>
  );
};

/** Start of the current 30-minute slot: earlier slots are in the past and cannot be picked. */
const currentSlotStart = (now: number) => Math.floor(now / 1_800_000) * 1_800_000;

const DateTimeSlot: React.FC<{ label: string; iso: string; onChange: (iso: string) => void; disabled: boolean }> = ({ label, iso, onChange, disabled }) => {
  const date = vnDateOf(iso);
  const time = new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(11, 16);
  const min = currentSlotStart(Date.now());
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <div className="flex gap-1.5">
        <input type="date" className={`${inputCls} min-w-0 flex-1`} value={date} min={vnDateOf(min)} disabled={disabled} onChange={(e) => e.target.value && onChange(vnDateTime(e.target.value, time).toISOString())} />
        <select className={`${inputCls.replace("w-full", "")} w-24 shrink-0`} value={time} disabled={disabled} onChange={(e) => onChange(vnDateTime(date, e.target.value).toISOString())}>
          {TIME_SLOTS_30MIN.map((t) => (
            <option key={t} value={t} disabled={vnDateTime(date, t).getTime() < min}>
              {t}
            </option>
          ))}
          {!TIME_SLOTS_30MIN.includes(time) && <option value={time}>{time}</option>}
        </select>
      </div>
    </div>
  );
};

/** One-room request: new check-in / check-out (30-minute slots, nothing in the past). */
export const TimesEditor: React.FC<{ request: BookingRequest; busy: boolean; onSave: SaveFn; onDone: () => void; onError: (m: string) => void }> = ({
  request,
  busy,
  onSave,
  onDone,
  onError,
}) => {
  const [checkinAt, setCheckinAt] = useState(request.checkinAt);
  const [checkoutAt, setCheckoutAt] = useState(request.checkoutAt);
  const save = async () => {
    if (Date.parse(checkinAt) < currentSlotStart(Date.now())) return onError("Giờ nhận phòng đã qua — chọn khung giờ khác.");
    if (Date.parse(checkoutAt) <= Date.parse(checkinAt)) return onError("Giờ trả phòng phải sau giờ nhận phòng.");
    const ok = await onSave({
      roomId: request.segments[0]?.room.id,
      bookingType: request.bookingType,
      checkinAt,
      checkoutAt,
      numGuests: request.numGuests,
      earlyCheckinHours: request.earlyCheckinHours ?? undefined,
      lateCheckoutHours: request.lateCheckoutHours ?? undefined,
    });
    if (ok) onDone();
  };
  return (
    <EditorShell title="Đổi giờ lưu trú" busy={busy} onCancel={onDone} onSave={save}>
      <div className="grid grid-cols-1 gap-2">
        <DateTimeSlot label="Nhận phòng" iso={checkinAt} onChange={setCheckinAt} disabled={busy} />
        <DateTimeSlot label="Trả phòng" iso={checkoutAt} onChange={setCheckoutAt} disabled={busy} />
      </div>
      <p className="text-[11px] text-slate-500">Giá sẽ được Booking Core tính lại theo giá niêm yết sau khi lưu.</p>
    </EditorShell>
  );
};

interface SearchRoom {
  room: { id: string; name: string; room_number?: string; room_class: string; property_id: string; max_guests?: number };
  available: boolean;
}

/** Free rooms for one segment's time (same branch), current room first. */
export const RoomPicker: React.FC<{
  request: BookingRequest;
  segmentIndex: number;
  busy: boolean;
  onPick: (roomId: string) => Promise<boolean>;
  onDone: () => void;
}> = ({ request, segmentIndex, busy, onPick, onDone }) => {
  const seg = request.segments[segmentIndex];
  const [rooms, setRooms] = useState<SearchRoom[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (!seg) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/availability/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bookingType: request.isSplit ? "dayuse" : request.bookingType,
            checkinAt: seg.checkinAt,
            checkoutAt: seg.checkoutAt,
            numGuests: request.numGuests,
            propertyId: request.propertyId,
          }),
        });
        if (!res.ok) throw new Error((await readFailure(res, "Không tải được danh sách phòng trống.")).message);
        const data = (await res.json()) as { rooms?: SearchRoom[] };
        if (!cancelled) setRooms((data.rooms ?? []).filter((r) => r.available && r.room.property_id === request.propertyId));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Không tải được danh sách phòng trống.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seg, request.isSplit, request.bookingType, request.numGuests, request.propertyId]);

  if (!seg) return null;
  return (
    <EditorShell
      title={`Đổi phòng${request.isSplit ? ` · chặng ${segmentIndex + 1}` : ""} (${vnShort(seg.checkinAt)} → ${vnShort(seg.checkoutAt)})`}
      busy={busy}
      onCancel={onDone}
      saveLabel="Đổi sang phòng này"
      onSave={async () => {
        if (!picked) return;
        if (await onPick(picked)) onDone();
      }}
    >
      {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
      {!error && rooms === null && <p className="text-xs text-slate-500">Đang tìm phòng trống…</p>}
      {rooms && rooms.length === 0 && <p className="text-xs font-semibold text-rose-600">Không còn phòng trống nào trong khung giờ này.</p>}
      {rooms && rooms.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto">
          {rooms.map(({ room }) => {
            const current = room.id === seg.room.id;
            const active = picked === room.id;
            return (
              <button
                key={room.id}
                type="button"
                disabled={busy || current}
                onClick={() => setPicked(room.id)}
                className={`text-left rounded-lg border px-2 py-1.5 text-xs transition-colors cursor-pointer disabled:cursor-default ${
                  active ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500" : current ? "border-slate-200 bg-slate-100 text-slate-400" : "border-slate-200 bg-white hover:border-emerald-300"
                }`}
              >
                <span className="block font-bold text-slate-800">{room.name}</span>
                <span className="block text-[10px] text-slate-500">
                  {classLabel(room.room_class)}
                  {current ? " · đang chọn" : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-slate-500">Giá sẽ được Booking Core tính lại theo giá niêm yết của phòng mới.</p>
    </EditorShell>
  );
};

interface SplitPlan {
  rank: number;
  kind: "same_class" | "mixed_class";
  moves: number;
  segments: { index: number; room: { id: string; name: string; roomClass: string }; checkinAt: string; checkoutAt: string; nights: number; price: { subtotal: number } }[];
  totals: { nights: number; subtotal: number; partnerPricing?: { guestTotal: number } };
}

/** Split stay: ask the planner again for the whole stay and replace the segments with one of its plans. */
export const SplitPlanFinder: React.FC<{ request: BookingRequest; busy: boolean; onUse: (segments: Body[]) => Promise<boolean>; onDone: () => void }> = ({
  request,
  busy,
  onUse,
  onDone,
}) => {
  const [plans, setPlans] = useState<SplitPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/availability/split-stay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            propertyId: request.propertyId,
            checkinAt: request.checkinAt,
            checkoutAt: request.checkoutAt,
            numGuests: request.numGuests,
            earlyCheckinHours: request.earlyCheckinHours ?? undefined,
            lateCheckoutHours: request.lateCheckoutHours ?? undefined,
          }),
        });
        if (!res.ok) throw new Error((await readFailure(res, "Không tìm được phương án ghép phòng.")).message);
        const data = (await res.json()) as { plans?: SplitPlan[] };
        if (!cancelled) setPlans(data.plans ?? []);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Không tìm được phương án ghép phòng.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [request.propertyId, request.checkinAt, request.checkoutAt, request.numGuests, request.earlyCheckinHours, request.lateCheckoutHours]);

  const current = useMemo(() => request.segments.map((s) => `${s.room.id}|${s.checkinAt}|${s.checkoutAt}`).join(","), [request.segments]);
  const chosen = plans?.find((p) => p.rank === picked) ?? null;

  return (
    <EditorShell
      title="Tìm lại phương án ghép phòng"
      busy={busy}
      onCancel={onDone}
      saveLabel="Dùng phương án này"
      onSave={async () => {
        if (!chosen) return;
        if (await onUse(chosen.segments.map((s) => ({ roomId: s.room.id, checkinAt: s.checkinAt, checkoutAt: s.checkoutAt })))) onDone();
      }}
    >
      {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
      {!error && plans === null && <p className="text-xs text-slate-500">Đang tìm phương án…</p>}
      {plans && plans.length === 0 && <p className="text-xs font-semibold text-rose-600">Không còn phương án ghép phòng nào cho khoảng thời gian này.</p>}
      {plans?.map((p) => {
        const same = p.segments.map((s) => `${s.room.id}|${s.checkinAt}|${s.checkoutAt}`).join(",") === current;
        return (
          <button
            key={p.rank}
            type="button"
            disabled={busy || same}
            onClick={() => setPicked(p.rank)}
            className={`w-full text-left rounded-lg border p-2 text-xs space-y-1 cursor-pointer disabled:cursor-default ${
              picked === p.rank ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500" : same ? "border-slate-200 bg-slate-100 text-slate-400" : "border-slate-200 bg-white hover:border-emerald-300"
            }`}
          >
            <span className="flex justify-between font-bold text-slate-800">
              <span>
                Phương án {p.rank} · {p.moves} lần đổi phòng{p.kind === "mixed_class" ? " · khác hạng" : ""}
                {same ? " · đang dùng" : ""}
              </span>
              <span>{vnd(p.totals.partnerPricing?.guestTotal ?? p.totals.subtotal)}</span>
            </span>
            {p.segments.map((s) => (
              <span key={s.index} className="block text-slate-600">
                {s.index + 1}. {s.room.name} ({classLabel(s.room.roomClass)}) · {vnShort(s.checkinAt)} → {vnShort(s.checkoutAt)} · {s.nights} đêm
              </span>
            ))}
          </button>
        );
      })}
    </EditorShell>
  );
};
