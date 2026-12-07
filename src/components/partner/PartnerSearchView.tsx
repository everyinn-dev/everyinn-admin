"use client";

// TODO(PTN-L): removed after PTN-L UAT — partners search and book on the landing (/doi-tac); no route renders this view.

/**
 * PTN-2 "Kiểm tra phòng trống" for partners: cơ sở, loại hình, ngày/giờ, số khách, hạng phòng → POST
 * /api/partner/availability/search (list price + partnerPricing, Core-masked). Day-use stays of 2+ nights at one cơ sở
 * may turn on "Cho phép ghép phòng trong suốt kì nghỉ" (SPL-1 planner). Times are VN time (vnInstant), past
 * check-ins are refused here before Core refuses them.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HourlyFields } from "@/components/bookings/HourlyFields";
import { OvernightFields } from "@/components/bookings/OvernightFields";
import { DayUseFields } from "@/components/bookings/DayUseFields";
import { Spinner } from "@/components/ui/Spinner";
import { SplitStayHint, SplitStayPanel } from "@/components/splitStay/SplitStayPanel";
import { useSplitStay, type SplitStayQuery } from "@/components/splitStay/useSplitStay";
import { BRANCH_SHORT } from "@/lib/roomClasses";
import { getVnToday } from "@/lib/timelineUtils";
import { addDaysToDate } from "@/lib/vnTime";
import { prefillFromQuery } from "@/lib/partnerPortalView";
import { planPartnerAmounts, splitStayEligible, stayInstants, type SplitStayPlan, type StayBookingType } from "@/lib/splitStayView";
import { usePartnerPortal } from "./PartnerShell";
import { PartnerRoomCard, type PartnerSearchRoom } from "./PartnerRoomCard";
import { PartnerRequestDialog, type RequestDraft } from "./PartnerRequestDialog";

const TYPES: { type: StayBookingType; label: string; sub: string; icon: string }[] = [
  { type: "hourly", label: "Theo Giờ", sub: "Combo 3h–8h", icon: "⏱️" },
  { type: "overnight", label: "Qua Đêm", sub: "Từ 21:00, 12 tiếng", icon: "🌙" },
  { type: "dayuse", label: "Theo Ngày", sub: "15:00 nhận – 12:00 trả", icon: "☀️" },
];

const vnNowHour = () => {
  const d = new Date(Date.now() + 7 * 3_600_000);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
};

/** Sensible future defaults in VN time: next whole hour today (08–20h), else tomorrow; day-use after 15:00 → tomorrow. */
function defaults() {
  const today = getVnToday();
  const h = vnNowHour();
  const nextHour = Math.ceil(h);
  const hourly = nextHour < 8 ? { date: today, hour: 8 } : nextHour <= 20 ? { date: today, hour: nextHour } : { date: addDaysToDate(today, 1), hour: 14 };
  const overnight = h >= 23 ? { date: addDaysToDate(today, 1), start: 22 } : { date: today, start: h >= 21 ? Math.min(24, Math.ceil(h) + 1) : 22 };
  return {
    hourly,
    overnightDate: overnight.date,
    overnightStart: overnight.start,
    dayuseDate: h >= 15 ? addDaysToDate(today, 1) : today,
  };
}

interface SearchResponse {
  rooms: PartnerSearchRoom[];
  searchedAt: string;
  error?: string;
}

export const PartnerSearchView: React.FC = () => {
  const router = useRouter();
  const params = useSearchParams();
  const { onUnauthorized } = usePartnerPortal();
  const [init] = useState(defaults);
  // "now" ticks each minute so a stay that starts while the page is open turns into "đã qua"
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const prefill = useMemo(() => prefillFromQuery(new URLSearchParams(params?.toString() ?? "")), [params]);

  const [propertyId, setPropertyId] = useState<string>(prefill?.propertyId ?? "");
  const [bookingType, setBookingType] = useState<StayBookingType>(prefill?.bookingType ?? "dayuse");
  const [numGuests, setNumGuests] = useState<number>(prefill?.numGuests ?? 2);
  const [roomClass, setRoomClass] = useState<string>(prefill?.roomClass ?? "");

  const [hourlyDate, setHourlyDate] = useState(prefill?.bookingType === "hourly" ? prefill.date : init.hourly.date);
  const [hourlyHour, setHourlyHour] = useState(prefill?.hour ?? init.hourly.hour);
  const [hourlyDuration, setHourlyDuration] = useState(prefill?.durationHours ?? 3);
  const [overnightDate, setOvernightDate] = useState(prefill?.bookingType === "overnight" ? prefill.date : init.overnightDate);
  const [overnightStart, setOvernightStart] = useState(prefill?.startHour ?? init.overnightStart);
  const [overnightEarly, setOvernightEarly] = useState(prefill?.bookingType === "overnight" ? prefill.earlyCheckinHours ?? 0 : 0);
  const [overnightLate, setOvernightLate] = useState(prefill?.bookingType === "overnight" ? prefill.lateCheckoutHours ?? 0 : 0);
  const [dayuseDate, setDayuseDate] = useState(prefill?.bookingType === "dayuse" ? prefill.date : init.dayuseDate);
  const [dayuseNights, setDayuseNights] = useState(prefill?.nights ?? 1);
  const [dayuseEarly, setDayuseEarly] = useState(prefill?.bookingType === "dayuse" ? prefill.earlyCheckinHours ?? 0 : 0);
  const [dayuseLate, setDayuseLate] = useState(prefill?.bookingType === "dayuse" ? prefill.lateCheckoutHours ?? 0 : 0);
  const [allowSplit, setAllowSplit] = useState(false);

  const [rooms, setRooms] = useState<PartnerSearchRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [draft, setDraft] = useState<{ seq: number; value: RequestDraft } | null>(null);
  const openDraft = (value: RequestDraft) => setDraft((prev) => ({ seq: (prev?.seq ?? 0) + 1, value }));

  const stay = useMemo(() => {
    const s =
      bookingType === "hourly"
        ? stayInstants({ bookingType, date: hourlyDate, hour: hourlyHour, durationHours: hourlyDuration })
        : bookingType === "overnight"
          ? stayInstants({ bookingType, date: overnightDate, startHour: overnightStart, earlyCheckinHours: overnightEarly, lateCheckoutHours: overnightLate })
          : stayInstants({ bookingType, date: dayuseDate, nights: dayuseNights, earlyCheckinHours: dayuseEarly, lateCheckoutHours: dayuseLate });
    return {
      bookingType,
      checkinAt: s.checkinAt.toISOString(),
      checkoutAt: s.checkoutAt.toISOString(),
      earlyCheckinHours: s.earlyCheckinHours,
      lateCheckoutHours: s.lateCheckoutHours,
      numGuests,
    };
  }, [bookingType, hourlyDate, hourlyHour, hourlyDuration, overnightDate, overnightStart, overnightEarly, overnightLate, dayuseDate, dayuseNights, dayuseEarly, dayuseLate, numGuests]);

  const isPast = Date.parse(stay.checkinAt) <= now;
  const nights = bookingType === "dayuse" ? dayuseNights : 0;
  const splitEligible = splitStayEligible(bookingType, nights);
  const splitOn = allowSplit && splitEligible && !isPast;

  // regular search (debounced, the newest wins)
  const search = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/partner/availability/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...stay, ...(roomClass ? { roomClass } : {}), ...(propertyId ? { propertyId } : {}) }),
          signal,
        });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const data = (await res.json().catch(() => ({}))) as SearchResponse;
        if (signal.aborted) return;
        if (!res.ok) {
          setRooms([]);
          setError(data.error || "Không kiểm tra được phòng trống.");
          return;
        }
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setError("Lỗi kết nối khi kiểm tra phòng trống. Vui lòng thử lại.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [stay, roomClass, propertyId, onUnauthorized],
  );

  useEffect(() => {
    if (isPast) return; // the results section is hidden; nothing to ask Core
    const ctrl = new AbortController();
    const t = setTimeout(() => search(ctrl.signal), 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [search, isPast, refreshKey]);

  const splitQuery: SplitStayQuery | null = useMemo(
    () =>
      splitOn && propertyId
        ? {
            propertyId,
            checkinAt: stay.checkinAt,
            checkoutAt: stay.checkoutAt,
            numGuests: stay.numGuests,
            earlyCheckinHours: stay.earlyCheckinHours,
            lateCheckoutHours: stay.lateCheckoutHours,
            ...(roomClass ? { roomClass } : {}),
          }
        : null,
    [splitOn, propertyId, stay, roomClass],
  );
  const split = useSplitStay("/api/partner/availability/split-stay", splitQuery, refreshKey);

  const available = useMemo(() => rooms.filter((r) => r.available && r.price), [rooms]);

  const openRoom = (item: PartnerSearchRoom) => {
    const amounts = item.price?.partnerPricing;
    if (!amounts) return;
    openDraft({
      kind: "room",
      room: { id: item.room.id, name: item.room.name, roomClass: item.room.roomClass, propertyId: item.room.propertyId },
      stay,
      amounts,
    });
  };
  const openPlan = (plan: SplitStayPlan) => {
    const amounts = planPartnerAmounts(plan);
    if (!amounts || !split.result) return;
    openDraft({
      kind: "split",
      propertyId: split.result.propertyId,
      plan,
      stay: { ...stay, bookingType: "dayuse", checkinAt: split.result.checkinAt, checkoutAt: split.result.checkoutAt },
      amounts,
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">Kiểm tra phòng trống</h1>
        <p className="text-xs sm:text-sm text-slate-500">Giá niêm yết + phí dịch vụ hệ thống = số khách trả. Chủ nhà duyệt yêu cầu rồi mới tạo đơn.</p>
      </div>

      <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4" aria-label="Tiêu chí tìm phòng">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="block text-xs font-bold text-slate-700 uppercase tracking-wide">Cơ sở</span>
            <select
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              className="w-full min-h-11 rounded-xl bg-white border border-slate-300 px-3 text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              <option value="">Tất cả cơ sở</option>
              {Object.entries(BRANCH_SHORT).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-xs font-bold text-slate-700 uppercase tracking-wide">Số khách</span>
            <select
              value={numGuests}
              onChange={(e) => setNumGuests(Number(e.target.value))}
              className="w-full min-h-11 rounded-xl bg-white border border-slate-300 px-3 text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} khách
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-xs font-bold text-slate-700 uppercase tracking-wide">Hạng phòng</span>
            <select
              value={roomClass}
              onChange={(e) => setRoomClass(e.target.value)}
              className="w-full min-h-11 rounded-xl bg-white border border-slate-300 px-3 text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              <option value="">Tất cả hạng phòng</option>
              <option value="haven">Haven</option>
              <option value="signature">Signature</option>
              <option value="premier">Premier</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Loại hình lưu trú">
          {TYPES.map((t) => {
            const on = t.type === bookingType;
            return (
              <button
                key={t.type}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setBookingType(t.type)}
                className={`p-2.5 sm:p-3 rounded-xl border text-left cursor-pointer flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 ${
                  on ? "bg-emerald-50 border-emerald-600 ring-2 ring-emerald-600/15" : "bg-slate-50 border-slate-200 hover:bg-white"
                }`}
              >
                <span className="text-xl" aria-hidden>
                  {t.icon}
                </span>
                <span>
                  <span className={`block text-sm font-extrabold ${on ? "text-emerald-950" : "text-slate-800"}`}>{t.label}</span>
                  <span className="hidden sm:block text-[11px] text-slate-500">{t.sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        {bookingType === "hourly" && (
          <HourlyFields
            checkinDate={hourlyDate}
            checkinHour={hourlyHour}
            durationHours={hourlyDuration}
            onSwitchBookingType={(target) => {
              if (target === "overnight") setOvernightDate(hourlyDate);
              else setDayuseDate(hourlyDate);
              setBookingType(target);
            }}
            onChangeDate={setHourlyDate}
            onChangeHour={setHourlyHour}
            onChangeDuration={setHourlyDuration}
          />
        )}
        {bookingType === "overnight" && (
          <OvernightFields
            checkinDate={overnightDate}
            startHour={overnightStart}
            earlyCheckinHours={overnightEarly}
            lateCheckoutHours={overnightLate}
            onChangeDate={setOvernightDate}
            onChangeStartHour={setOvernightStart}
            onChangeEarlyCheckin={setOvernightEarly}
            onChangeLateCheckout={setOvernightLate}
          />
        )}
        {bookingType === "dayuse" && (
          <DayUseFields
            checkinDate={dayuseDate}
            nights={dayuseNights}
            earlyCheckinHours={dayuseEarly}
            lateCheckoutHours={dayuseLate}
            onChangeDate={setDayuseDate}
            onChangeNights={setDayuseNights}
            onChangeEarlyCheckin={setDayuseEarly}
            onChangeLateCheckout={setDayuseLate}
          />
        )}

        {splitEligible && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={allowSplit}
                onChange={(e) => setAllowSplit(e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded border-slate-300 accent-emerald-600"
              />
              <span>
                <span className="block text-sm font-bold text-slate-900">Cho phép ghép phòng trong suốt kì nghỉ</span>
                <span className="block text-[11px] text-slate-500">Khách có thể đổi phòng giữa kỳ nghỉ (cùng cơ sở) khi không còn phòng trống liên tục.</span>
              </span>
            </label>
            {allowSplit && !propertyId && <p className="text-xs font-semibold text-amber-800">Chọn một cơ sở ở trên để xem phương án ghép phòng.</p>}
          </div>
        )}

        {isPast && (
          <p role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-semibold">
            ⏰ Giờ nhận phòng đã qua — vui lòng chọn ngày / giờ khác.
          </p>
        )}
      </section>

      {splitOn && propertyId && (
        <div className="space-y-3">
          <SplitStayHint result={split.result} />
          <SplitStayPanel result={split.result} loading={split.loading} error={split.error} showPartner onPick={openPlan} />
        </div>
      )}

      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">⚠️ {error}</div>}

      {!isPast && (
        <section className="space-y-3" aria-label="Phòng trống">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900">
              {splitOn ? "Phòng trống suốt kỳ nghỉ" : "Phòng trống"}{" "}
              {!loading && <span className="ml-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold align-middle">{available.length}</span>}
            </h2>
            <button
              type="button"
              onClick={() => setRefreshKey((k) => k + 1)}
              disabled={loading}
              className="min-h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              ↻ Làm mới
            </button>
          </div>
          {loading ? (
            <div className="h-40 rounded-2xl bg-white border border-slate-200 flex items-center justify-center gap-3 text-sm text-slate-500">
              <Spinner size="md" /> Đang kiểm tra phòng trống…
            </div>
          ) : available.length === 0 ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-1">
              <p className="text-2xl" aria-hidden>
                🏨
              </p>
              <p className="text-sm font-bold text-slate-900">Không còn phòng trống cho khung này</p>
              <p className="text-xs text-slate-500">
                {splitEligible && !allowSplit ? "Thử bật “Cho phép ghép phòng trong suốt kì nghỉ” hoặc đổi ngày / hạng phòng." : "Thử đổi ngày, giờ hoặc hạng phòng."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {available.map((item) => (
                <PartnerRoomCard key={item.room.id} item={item} onRequest={openRoom} />
              ))}
            </div>
          )}
        </section>
      )}

      {draft && (
        <PartnerRequestDialog
          key={draft.seq}
          draft={draft.value}
          onClose={() => setDraft(null)}
          onCreated={(id) => {
            setDraft(null);
            router.push(`/partner/requests?request=${encodeURIComponent(id)}`);
          }}
          onStale={() => setRefreshKey((k) => k + 1)}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
};
