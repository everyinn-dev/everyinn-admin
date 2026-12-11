"use client";

/**
 * PC-1: "Thử giá" — a test zone on the live system. Pick a room, booking type, time and guests; Booking Core prices
 * that real stay and judges EVERY promotion against it (why it applies or not), then shows what a guest gets
 * automatically (public promotions: best single vs. stackable together). Nothing is held or booked.
 */
import React, { useMemo, useState } from "react";
import { useRooms } from "@/lib/useRooms";
import { branchLabel } from "@/lib/roomClasses";

type Kind = "hourly" | "overnight" | "dayuse";
interface PreviewPromo {
  id: string;
  name: string;
  code: string | null;
  campaignName: string | null;
  isPublic: boolean;
  isStackable: boolean;
  eligible: boolean;
  reason: string | null;
  discount: number;
  appliedNights: number | null;
  totalNights: number | null;
}
interface PreviewResult {
  price: { basePrice: number; subtotal: number; holidaySurcharge: number; extraGuestFee: number; comboLabel: string | null; nights: { date: string; basePrice: number }[] };
  promotions: PreviewPromo[];
  automatic: { stacked: boolean; discount: number; total: number; parts: { id: string; name: string; discount: number }[] };
  tier: string | null;
}

const SHIFTS = [
  { code: "21-9", label: "21h – 9h", start: 21, hours: 12 },
  { code: "22-10", label: "22h – 10h", start: 22, hours: 12 },
  { code: "23-11", label: "23h – 11h", start: 23, hours: 12 },
  { code: "24-12", label: "24h – 12h", start: 24, hours: 12 },
];
const vnd = (n: number) => `${n.toLocaleString("vi-VN")}đ`;
const todayVn = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const plusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** VN wall time → ISO instant; hour may be ≥ 24 (next day) */
const vnAt = (date: string, hour: number, minute = 0) => new Date(Date.parse(`${date}T00:00:00+07:00`) + (hour * 60 + minute) * 60_000).toISOString();
const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dayLabel = (ymd: string) => `${WEEKDAY[new Date(`${ymd}T00:00:00Z`).getUTCDay()]} ${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

export function PromoSandbox() {
  const rooms = useRooms(true);
  const [roomId, setRoomId] = useState("");
  const [kind, setKind] = useState<Kind>("overnight");
  const [date, setDate] = useState(plusDays(todayVn(), 1));
  const [out, setOut] = useState(plusDays(todayVn(), 2));
  const [start, setStart] = useState("14:00");
  const [hours, setHours] = useState(3);
  const [shift, setShift] = useState("22-10");
  const [guests, setGuests] = useState(2);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PreviewResult | null>(null);
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];

  const stay = useMemo(() => {
    if (kind === "hourly") {
      const [h, m] = start.split(":").map(Number);
      return { checkinAt: vnAt(date, h ?? 14, m ?? 0), checkoutAt: vnAt(date, (h ?? 14) + hours, m ?? 0) };
    }
    if (kind === "overnight") {
      const s = SHIFTS.find((x) => x.code === shift) ?? SHIFTS[1]!;
      return { checkinAt: vnAt(date, s.start), checkoutAt: vnAt(date, s.start + s.hours) };
    }
    return { checkinAt: vnAt(date, 15), checkoutAt: vnAt(out > date ? out : plusDays(date, 1), 12) };
  }, [kind, date, out, start, hours, shift]);

  const run = async () => {
    if (!room) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/promotions/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: room.id, bookingType: kind, ...stay, numGuests: guests, phone: phone.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as PreviewResult & { error?: string };
      if (!res.ok) throw new Error(data.error || "Không thử được giá cho lịch này.");
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const eligible = result?.promotions.filter((p) => p.eligible) ?? [];
  const rest = result?.promotions.filter((p) => !p.eligible) ?? [];
  const input = "w-full rounded-lg bg-white border border-slate-300 px-2.5 py-2 text-xs font-semibold";

  return (
    <details className="rounded-2xl bg-white border border-sky-200 shadow-xs group">
      <summary className="cursor-pointer list-none p-4 flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold text-sky-900">🧪 Thử giá với ưu đãi hiện tại</span>
        <span className="text-[11px] text-slate-500 group-open:hidden">Chọn phòng, kiểu đặt, thời gian để xem ưu đãi áp thế nào</span>
      </summary>
      <div className="px-4 pb-4 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label className="text-[11px] font-bold text-slate-700 col-span-2 sm:col-span-1">
            Phòng
            <select value={room?.id ?? ""} onChange={(e) => setRoomId(e.target.value)} className={`mt-1 ${input}`}>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.room_number} · {r.room_class}
                  {r.property_id && r.property_id !== "prop-01" ? ` · ${branchLabel(r.property_id)}` : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="col-span-2 sm:col-span-2">
            <span className="text-[11px] font-bold text-slate-700">Kiểu đặt</span>
            <div className="mt-1 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ["hourly", "Combo giờ"],
                  ["overnight", "Qua đêm"],
                  ["dayuse", "Theo ngày"],
                ] as [Kind, string][]
              ).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k} className={`py-1.5 rounded-md text-xs font-bold ${kind === k ? "bg-white shadow-xs text-slate-900" : "text-slate-500"}`}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <label className="text-[11px] font-bold text-slate-700">
            Khách
            <select value={guests} onChange={(e) => setGuests(Number(e.target.value))} className={`mt-1 ${input}`}>
              {[1, 2, 3, 4].map((g) => (
                <option key={g} value={g}>
                  {g} khách
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 [&>*]:min-w-0">
          <label className="text-[11px] font-bold text-slate-700">
            {kind === "overnight" ? "Đêm" : kind === "dayuse" ? "Nhận phòng (15h)" : "Ngày"}
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1 ${input}`} />
          </label>
          {kind === "hourly" && (
            <>
              <label className="text-[11px] font-bold text-slate-700">
                Giờ vào
                <input type="time" step={1800} value={start} onChange={(e) => setStart(e.target.value)} className={`mt-1 ${input}`} />
              </label>
              <label className="text-[11px] font-bold text-slate-700">
                Số giờ
                <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={`mt-1 ${input}`}>
                  {[3, 4, 5, 6, 8, 10].map((h) => (
                    <option key={h} value={h}>
                      {h} giờ
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {kind === "overnight" && (
            <label className="text-[11px] font-bold text-slate-700">
              Ca
              <select value={shift} onChange={(e) => setShift(e.target.value)} className={`mt-1 ${input}`}>
                {SHIFTS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === "dayuse" && (
            <label className="text-[11px] font-bold text-slate-700">
              Trả phòng (12h)
              <input type="date" value={out} min={plusDays(date, 1)} onChange={(e) => setOut(e.target.value)} className={`mt-1 ${input}`} />
            </label>
          )}
          <label className="text-[11px] font-bold text-slate-700">
            SĐT khách <span className="font-normal text-slate-400">(ưu đãi hạng thành viên)</span>
            <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Tuỳ chọn" className={`mt-1 ${input}`} />
          </label>
        </div>

        <button type="button" onClick={run} disabled={loading || !room} className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-sky-700 text-white text-xs font-extrabold disabled:opacity-50">
          {loading ? "Đang tính…" : "Kiểm tra giá & ưu đãi"}
        </button>
        {error && <p className="text-xs font-semibold text-rose-700">{error}</p>}

        {result && (
          <div className="space-y-3">
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase">Giá niêm yết</span>
                <b className="font-mono">{vnd(result.price.basePrice)}</b>
              </div>
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase">Phụ thu</span>
                <b className="font-mono">{vnd(result.price.subtotal - result.price.basePrice)}</b>
              </div>
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase">Khách được giảm tự động</span>
                <b className="font-mono text-emerald-700">−{vnd(result.automatic.discount)}</b>
              </div>
              <div>
                <span className="block text-[10px] font-bold text-slate-500 uppercase">Khách trả</span>
                <b className="font-mono text-slate-900">{vnd(result.automatic.total)}</b>
              </div>
              {result.price.nights.length > 1 && (
                <p className="col-span-2 sm:col-span-4 text-[11px] text-slate-600">
                  {result.price.nights.map((n) => `${dayLabel(n.date)}: ${vnd(n.basePrice)}`).join(" · ")}
                </p>
              )}
              <p className="col-span-2 sm:col-span-4 text-[11px] text-slate-600">
                {result.automatic.parts.length === 0
                  ? "Không có ưu đãi công khai nào tự áp cho lịch này."
                  : `${result.automatic.stacked ? "Cộng dồn" : "Tự áp"}: ${result.automatic.parts.map((p) => `${p.name} (−${vnd(p.discount)})`).join(" + ")}`}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-bold text-emerald-800 mb-1">✓ Áp được ({eligible.length})</p>
              <ul className="space-y-1">
                {eligible.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-1.5 text-xs">
                    <span className="min-w-0">
                      <b className="block truncate">{p.name}</b>
                      <span className="text-[11px] text-slate-500">
                        {p.isPublic ? "Tự áp" : p.code ? `Mã ${p.code}` : "Nhân viên chọn"}
                        {p.isStackable ? " · cộng dồn" : ""}
                        {p.appliedNights && p.totalNights ? ` · ${p.appliedNights}/${p.totalNights} đêm` : ""}
                        {p.campaignName ? ` · ${p.campaignName}` : ""}
                      </span>
                    </span>
                    <b className="font-mono text-emerald-700 shrink-0">−{vnd(p.discount)}</b>
                  </li>
                ))}
                {eligible.length === 0 && <li className="text-[11px] text-slate-500">Không có ưu đãi nào áp được.</li>}
              </ul>
            </div>
            <details>
              <summary className="cursor-pointer text-[11px] font-bold text-slate-600">✗ Không áp ({rest.length}) — xem lý do</summary>
              <ul className="mt-1 space-y-1">
                {rest.map((p) => (
                  <li key={p.id} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs">
                    <b>{p.name}</b>
                    <span className="block text-[11px] text-slate-500">{p.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}
      </div>
    </details>
  );
}
