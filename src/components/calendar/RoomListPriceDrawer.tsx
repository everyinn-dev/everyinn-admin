"use client";
/**
 * RP-3 — list price per room (Giá niêm yết). Sets the room's own Combo 3h / Qua đêm / Theo ngày price through
 * PUT /api/room-rates for this room, the selected rooms, or the whole class of one branch. Calendar date prices
 * still win over it; existing bookings never change. Same look and feel as RateOverrideDrawer.
 */
import React, { useMemo, useState } from "react";
import { useToast } from "../ui/Toast";
import { vnd } from "@/shared/booking-kit/format";
import { clearCache, CACHE_KEY } from "@/lib/localCache";
import { branchLabel, classLabel } from "@/lib/roomClasses";
import { PLAN_LABEL, type CalendarPlan, type CalendarRoom } from "./types";

type Scope = "room" | "selected" | "class";
const PLANS: CalendarPlan[] = ["combo3h", "overnight", "dayroom"];

interface Props {
  /** the room the drawer opened for ("Phòng này") */
  room: CalendarRoom;
  /** rooms of the current calendar selection (may be just `room`) */
  selectedRooms: CalendarRoom[];
  /** every room in the matrix, to know the current prices of a whole class */
  allRooms: CalendarRoom[];
  /** Booking Core booking_configs.room_pricing.enabled */
  roomPricingEnabled: boolean;
  onClose: () => void;
  onDone: () => void;
}

const toInput = (n: number | null | undefined) => (typeof n === "number" ? String(n) : "");

export const RoomListPriceDrawer: React.FC<Props> = ({ room, selectedRooms, allRooms, roomPricingEnabled, onClose, onDone }) => {
  const toast = useToast();
  const multi = selectedRooms.length > 1;
  const [scope, setScope] = useState<Scope>(multi ? "selected" : "room");
  const [values, setValues] = useState<Record<CalendarPlan, string>>(() => ({
    combo3h: toInput(room.listRates?.combo3h),
    overnight: toInput(room.listRates?.overnight),
    dayroom: toInput(room.listRates?.dayroom),
  }));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const className = classLabel(room.roomClass);
  const branch = branchLabel(room.propertyId);
  const targets = useMemo(() => {
    if (scope === "room") return [room];
    if (scope === "selected") return selectedRooms;
    return allRooms.filter((r) => r.roomClass === room.roomClass && (r.propertyId ?? null) === (room.propertyId ?? null));
  }, [scope, room, selectedRooms, allRooms]);

  const submit = async () => {
    const rates: Partial<Record<CalendarPlan, number>> = {};
    for (const p of PLANS) {
      const raw = values[p].replace(/[^\d]/g, "");
      if (!values[p].trim()) continue;
      const n = Math.round(Number(raw));
      if (!raw || !Number.isFinite(n)) return toast.error(`Giá ${PLAN_LABEL[p]} không hợp lệ.`);
      // send only plans that would change at least one target room
      if (targets.some((r) => (r.listRates?.[p] ?? null) !== n)) rates[p] = n;
    }
    if (Object.keys(rates).length === 0) return toast.warning("Chưa đổi giá nào.");
    const body =
      scope === "class"
        ? { roomClass: room.roomClass, ...(room.propertyId ? { propertyId: room.propertyId } : {}), rates, note }
        : { roomIds: targets.map((r) => r.id), rates, note };
    setBusy(true);
    try {
      const res = await fetch("/api/room-rates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { error?: string; updated?: number };
      if (!res.ok) throw new Error(data.error ?? "Không lưu được giá niêm yết.");
      // booking forms estimate prices from the cached pricing rules — drop them so they refetch
      clearCache(CACHE_KEY.PRICING_RULES);
      toast.success(`Đã lưu giá niêm yết (${data.updated ?? Object.keys(rates).length} thay đổi).`);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không lưu được giá niêm yết.");
    } finally {
      setBusy(false);
    }
  };

  const scopes: { v: Scope; label: string }[] = [
    { v: "room", label: `Phòng này: ${room.roomNumber}` },
    ...(multi ? [{ v: "selected" as const, label: `Các phòng đã chọn: ${selectedRooms.map((r) => r.roomNumber).join(", ")}` }] : []),
    { v: "class", label: `Cả hạng ${className}${branch ? ` ở chi nhánh ${branch}` : ""}` },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Giá niêm yết">
      <button type="button" aria-label="Đóng" className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative w-full max-w-md h-full bg-white shadow-xl overflow-y-auto flex flex-col">
        <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Giá niêm yết</p>
            <h2 className="text-lg font-black text-slate-900">
              {room.roomNumber} · {className}
              {branch ? ` · ${branch}` : ""}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="h-10 w-10 rounded-xl hover:bg-slate-100 text-slate-500" aria-label="Đóng">
            ✕
          </button>
        </div>

        <div className="p-5 space-y-5 flex-1">
          {!roomPricingEnabled ? (
            <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Hệ thống đang tính giá theo hạng (chưa bật giá theo phòng) — giá lưu lại sẽ dùng khi bật.</p>
          ) : null}

          <fieldset className="space-y-1.5">
            <legend className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">Áp dụng cho</legend>
            {scopes.map(({ v, label }) => (
              <label key={v} className={`flex items-center gap-2 p-3 rounded-xl border cursor-pointer ${scope === v ? "border-emerald-400 bg-emerald-50" : "border-slate-200"}`}>
                <input type="radio" name="list-scope" checked={scope === v} onChange={() => setScope(v)} className="accent-emerald-600" />
                <span className="text-sm text-slate-800">{label}</span>
              </label>
            ))}
          </fieldset>

          <div className="space-y-3">
            {PLANS.map((p) => {
              const classPrice = room.classRates?.[p];
              return (
                <label key={p} className="block">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">{PLAN_LABEL[p]} (VND)</span>
                  <input
                    inputMode="numeric"
                    value={values[p]}
                    onChange={(e) => setValues((prev) => ({ ...prev, [p]: e.target.value }))}
                    placeholder={typeof classPrice === "number" ? String(classPrice) : "VD: 450000"}
                    className="mt-1.5 w-full h-11 md:h-10 rounded-xl border border-slate-300 px-3 text-sm bg-white tabular-nums"
                  />
                  <span className="text-[11px] text-slate-500">Giá hạng: {typeof classPrice === "number" ? vnd(classPrice) : "—"}</span>
                </label>
              );
            })}
          </div>

          <label className="block">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">Ghi chú nội bộ</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="VD: Phòng góc, view đẹp" className="mt-1.5 w-full h-11 md:h-10 rounded-xl border border-slate-300 px-3 text-sm bg-white" />
          </label>

          <p className="text-[11px] text-slate-500">Áp dụng cho báo giá mới. Giá đã đặt riêng cho từng ngày trên lịch vẫn được ưu tiên. Booking đã có không đổi.</p>
        </div>

        <div className="p-5 border-t border-slate-100 flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 h-11 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700">
            Huỷ
          </button>
          <button type="button" onClick={submit} disabled={busy} className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black disabled:opacity-50">
            {busy ? "Đang lưu…" : "Lưu giá niêm yết"}
          </button>
        </div>
      </div>
    </div>
  );
};
