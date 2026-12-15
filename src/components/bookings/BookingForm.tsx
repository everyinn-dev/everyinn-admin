"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCoreRoomPrice } from "@/lib/useCoreRoomPrice";
import { resolveIntentKey, type IntentKey } from "@/lib/intentKey";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookingRulesConfig,
  BookingType,
  LoyaltyTier,
  Member,
  PricingRule,
  Promotion,
  Room,
  SurchargeRule,
} from "@/types";
import { calculatePrice } from "@/lib/pricing";
import { vnDateOf, vnDateTime, vnInstant } from "@/lib/vnTime";
import { lookupMemberByPhone, PhoneLookupField } from "./PhoneLookupField";
import { CustomerSearchCombobox } from "./CustomerSearchCombobox";
import { useGuestAutofill } from "./useGuestAutofill";
import { BookingTypeTabs } from "./BookingTypeTabs";
import { HourlyFields } from "./HourlyFields";
import { OvernightFields } from "./OvernightFields";
import { DayUseFields } from "./DayUseFields";
import { CustomFields } from "./CustomFields";
import { RoomSelectorCards } from "./RoomSelectorCards";
import { useRoomLocks } from "@/lib/useRoomLocks";
import { PriceSummaryCard } from "./PriceSummaryCard";
import { PromotionSelector } from "./PromotionSelector";
import { DepositSection } from "./DepositSection";
import { CollectionSection } from "./CollectionSection";
import type { CollectionMode, PaymentMethod } from "@/lib/bookingCollection";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { notifyDataChanged } from "@/lib/syncEvents";

interface BookingFormProps {
  initialRooms: Room[];
  initialPricingRules: PricingRule[];
  initialSurchargeRules?: SurchargeRule[];
  bookingRules?: BookingRulesConfig;
  hourlySlots?: number[];
}

export const BookingForm: React.FC<BookingFormProps> = ({
  initialRooms,
  initialPricingRules,
  initialSurchargeRules = [],
  bookingRules,
  hourlySlots,
}) => {
  const router = useRouter();
  const toast = useToast();
  const searchParams = useSearchParams();

  // Query param prefill (if receptionist clicked "+ Đặt phòng này" from dashboard or rebook from drawer)
  const queryRoomId = searchParams.get("roomId");
  const queryDate = searchParams.get("date");
  const queryHour = searchParams.get("hour");
  const queryPhone = searchParams.get("phone");
  const queryName = searchParams.get("name");

  // Today in Vietnam (UTC+7)
  const defaultDate =
    queryDate || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

  // Guest block: one source of truth for the social-search dropdown and the phone lookup.
  const guest = useGuestAutofill({ phone: queryPhone || "", name: queryName || "" });
  const { phone, name, instagram, facebook, zalo } = guest.fields;
  const setName = (v: string) => guest.setField("name", v);
  const setInstagram = (v: string) => guest.setField("instagram", v);
  const setFacebook = (v: string) => guest.setField("facebook", v);
  const setZalo = (v: string) => guest.setField("zalo", v);
  const foundMember = guest.member;
  // Guest count state (Haven max 2, Signature max 4)
  const [numGuests, setNumGuests] = useState<number>(2);
  const [updatingSocial, setUpdatingSocial] = useState(false);
  const [socialUpdateFeedback, setSocialUpdateFeedback] = useState<string | null>(null);

  // Room selection
  const [roomId, setRoomId] = useState<string>(
    queryRoomId && initialRooms.some((r) => r.id === queryRoomId)
      ? queryRoomId
      : initialRooms[0]?.id || ""
  );

  // Booking Type & Notes
  const [bookingType, setBookingType] = useState<BookingType>("hourly");
  const [closingNote, setClosingNote] = useState("");
  const [note, setNote] = useState("");

  // Hourly specific
  const [hourlyDate, setHourlyDate] = useState(defaultDate);
  const [hourlyCheckinHour, setHourlyCheckinHour] = useState(
    queryHour ? parseInt(queryHour, 10) : 14
  );
  const [hourlyDuration, setHourlyDuration] = useState(3); // 3h combo default

  // Overnight specific
  const [overnightDate, setOvernightDate] = useState(defaultDate);
  const [overnightStartHour, setOvernightStartHour] = useState(
    queryHour && [21, 22, 23, 24].includes(parseInt(queryHour, 10))
      ? parseInt(queryHour, 10)
      : 22
  );
  const [overnightEarlyHours, setOvernightEarlyHours] = useState(0);
  const [overnightLateHours, setOvernightLateHours] = useState(0);

  // Day use specific
  const [dayuseDate, setDayuseDate] = useState(defaultDate);
  const [dayuseNights, setDayuseNights] = useState(1);
  const [dayuseEarlyHours, setDayuseEarlyHours] = useState(0);
  const [dayuseLateHours, setDayuseLateHours] = useState(0);

  // Custom specific
  const [customCheckinDate, setCustomCheckinDate] = useState(defaultDate);
  const [customCheckinTime, setCustomCheckinTime] = useState("14:00");
  const nextDayStr = useMemo(() => {
    const d = new Date(`${defaultDate}T00:00:00`);
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }, [defaultDate]);
  const [customCheckoutDate, setCustomCheckoutDate] = useState(nextDayStr);
  const [customCheckoutTime, setCustomCheckoutTime] = useState("12:00");
  const [customPrice, setCustomPrice] = useState<number>(0);
  const [selectedPromotion, setSelectedPromotion] = useState<Promotion | null>(null);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  // owner rule 2026-12-14: a custom (hand-typed) booking takes no promotion — the typed price is the final price
  const changeType = (t: BookingType) => {
    setBookingType(t);
    if (t === "custom") {
      setSelectedPromotion(null);
      setDiscountAmount(0);
    }
  };

  // Money collected at creation (EI-FINANCE-ONTOLOGY-001): nothing is recorded as paid unless staff say so.
  const [collection, setCollection] = useState<CollectionMode>("full");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const isDeposit = collection === "deposit";
  const setIsDeposit = (on: boolean) => setCollection(on ? "deposit" : "none");
  const [depositAmount, setDepositAmount] = useState<number>(0);
  const [depositDueDate, setDepositDueDate] = useState<string>("");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  // Double submit guard: the ref blocks a second click in the same tick (React state is async); `redirecting`
  // keeps the button locked during the 1.5 s before the redirect, when the booking already exists.
  const inFlightRef = useRef(false);
  const [redirecting, setRedirecting] = useState(false);
  // One Idempotency-Key per booking intent: the same form content reuses the key, so a retry after a lost
  // response is replayed by Booking Core instead of creating a second booking. A changed form or a rejected
  // request gets a fresh key.
  const intentRef = useRef<IntentKey | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Selected room object
  const selectedRoom = useMemo(() => {
    return initialRooms.find((r) => r.id === roomId) || initialRooms[0] || null;
  }, [initialRooms, roomId]);

  // Capacity safety guard: Haven max 2, Signature max 4
  useEffect(() => {
    if (selectedRoom && numGuests > selectedRoom.max_guests) {
      setNumGuests(selectedRoom.max_guests);
    }
  }, [selectedRoom, numGuests]);

  // Compute actual checkinAt & checkoutAt Date objects based on selected tab
  const {
    calculatedCheckinAt,
    calculatedCheckoutAt,
    calculatedEarlyHours,
    calculatedLateHours,
  } = useMemo(() => {
    if (bookingType === "hourly") {
      const d = vnInstant(hourlyDate, hourlyCheckinHour);
      const out = new Date(d.getTime() + hourlyDuration * 3600 * 1000);
      return {
        calculatedCheckinAt: d,
        calculatedCheckoutAt: out,
        calculatedEarlyHours: 0,
        calculatedLateHours: 0,
      };
    }

    if (bookingType === "overnight") {
      const maxEarly = Math.max(0, overnightStartHour - 21);
      const earlyH = Math.min(maxEarly, Math.max(0, overnightEarlyHours));
      const d = vnInstant(overnightDate, overnightStartHour - earlyH);
      const out = vnInstant(overnightDate, overnightStartHour + 12 + overnightLateHours);
      return {
        calculatedCheckinAt: d,
        calculatedCheckoutAt: out,
        calculatedEarlyHours: earlyH,
        calculatedLateHours: overnightLateHours,
      };
    }

    if (bookingType === "dayuse") {
      const earlyH = Math.max(0, dayuseEarlyHours);
      const d = vnInstant(dayuseDate, 15 - earlyH);
      const out = vnInstant(dayuseDate, 12 + dayuseLateHours, 0, dayuseNights);
      return {
        calculatedCheckinAt: d,
        calculatedCheckoutAt: out,
        calculatedEarlyHours: earlyH,
        calculatedLateHours: dayuseLateHours,
      };
    }

    // Custom
    const d = vnDateTime(customCheckinDate, customCheckinTime);
    const out = vnDateTime(customCheckoutDate, customCheckoutTime);
    return {
      calculatedCheckinAt: d,
      calculatedCheckoutAt: out,
      calculatedEarlyHours: 0,
      calculatedLateHours: 0,
    };
  }, [
    bookingType,
    hourlyDate,
    hourlyCheckinHour,
    hourlyDuration,
    overnightDate,
    overnightStartHour,
    overnightEarlyHours,
    overnightLateHours,
    dayuseDate,
    dayuseNights,
    dayuseEarlyHours,
    dayuseLateHours,
    customCheckinDate,
    customCheckinTime,
    customCheckoutDate,
    customCheckoutTime,
  ]);

  // Calculate Raw Subtotal (before promotion discount) to feed into PromotionSelector
  // Room locks overlapping the chosen stay: grey those rooms out before submit (Core still re-checks on save).
  const lockedRooms = useRoomLocks(calculatedCheckinAt, calculatedCheckoutAt);

  const rawPricing = useMemo(() => {
    if (!selectedRoom) return null;
    try {
      return calculatePrice({
        bookingType,
        roomClass: selectedRoom.room_class,
        roomId: selectedRoom.id, // RP-3: per-room list price when Core prices by room
        checkinAt: calculatedCheckinAt,
        checkoutAt: calculatedCheckoutAt,
        earlyCheckinHours: calculatedEarlyHours,
        lateCheckoutHours: calculatedLateHours,
        numGuests,
        pricingRules: initialPricingRules,
        surchargeRules: initialSurchargeRules,
        customPrice,
        discountAmount: 0,
      });
    } catch {
      return null;
    }
  }, [
    selectedRoom,
    bookingType,
    calculatedCheckinAt,
    calculatedCheckoutAt,
    calculatedEarlyHours,
    calculatedLateHours,
    numGuests,
    initialPricingRules,
    initialSurchargeRules,
    customPrice,
  ]);

  // Freshness audit: Core's price for this room & stay (calendar date prices, current list price) — the local
  // estimate stays as the breakdown and the fallback while Core answers.
  const corePrice = useCoreRoomPrice({
    roomId: selectedRoom?.id,
    roomClass: selectedRoom?.room_class,
    bookingType,
    checkinAt: calculatedCheckinAt,
    checkoutAt: calculatedCheckoutAt,
    earlyCheckinHours: calculatedEarlyHours,
    lateCheckoutHours: calculatedLateHours,
    numGuests,
    enabled: bookingType !== "custom",
  });

  // Calculate live pricing with active promotion discount
  const currentPricing = useMemo(() => {
    if (!rawPricing) return null;
    const basePrice = corePrice?.basePrice ?? rawPricing.basePrice;
    const validDiscount = Math.min(discountAmount, basePrice);
    const totalBeforeDiscount =
      corePrice?.subtotal ??
      rawPricing.basePrice +
        rawPricing.holidaySurcharge +
        rawPricing.totalExtraFee +
        rawPricing.extraGuestFee;
    return {
      ...rawPricing,
      basePrice,
      discountAmount: validDiscount,
      totalPrice: Math.max(0, totalBeforeDiscount - validDiscount),
      /** true = the total is Core's own price (else the local estimate) */
      fromCore: !!corePrice,
    };
  }, [rawPricing, discountAmount, corePrice]);

  // CDP auto-fill (phone lookup or social search): refill the whole guest block from the profile.
  const handleMemberFound = (member: Member) => {
    guest.selectMember(member);
    setSocialUpdateFeedback(null);
  };

  const handleMemberNotFound = () => {
    guest.memberNotFound();
    setSocialUpdateFeedback(null);
  };

  // Prefill phone lookup if navigated from Rebook button
  useEffect(() => {
    if (queryPhone && queryPhone.trim().length >= 9) {
      lookupMemberByPhone(queryPhone)
        .then((r) => {
          if (r.member) handleMemberFound(r.member);
        })
        .catch((err) => console.error("Prefill phone lookup error:", err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryPhone]);

  // Direct social update for returning guests by phone key
  const handleDirectUpdateSocial = async () => {
    const cleanPhone = phone.trim();
    if (!cleanPhone) {
      setErrorMsg("Vui lòng nhập số điện thoại khách hàng.");
      return;
    }
    const cleanIg = instagram.trim();
    const cleanFb = facebook.trim();
    const cleanZalo = zalo.trim();
    if (!cleanIg && !cleanFb && !cleanZalo) {
      setErrorMsg("Vui lòng nhập tài khoản Facebook, Instagram hoặc Zalo (bắt buộc có ít nhất 1 trong 3).");
      return;
    }

    setUpdatingSocial(true);
    setSocialUpdateFeedback(null);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/members/${cleanPhone}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instagram: cleanIg,
          facebook: cleanFb,
          zalo: cleanZalo,
          fullName: name.trim() || undefined,
        }),
      });
      const data = (await res.json()) as any;
      if (!res.ok) {
        const errorText = data.error || "Không thể cập nhật hồ sơ khách hàng.";
        toast.error(errorText, "Lỗi cập nhật mạng xã hội");
        throw new Error(errorText);
      }
      guest.profileSaved((prev) => ({
        ...prev,
        ...(data.member ?? {}),
        instagram: cleanIg,
        facebook: cleanFb,
        zalo: cleanZalo,
        full_name: name.trim() || prev.full_name,
      }));
      const msg = "Đã lưu cập nhật MXH (Insta/FB/Zalo) vào hồ sơ khách theo SĐT!";
      setSocialUpdateFeedback(msg);
      toast.success(msg, "Cập nhật CDP");
      setTimeout(() => setSocialUpdateFeedback(null), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || "Lỗi khi cập nhật hồ sơ.");
    } finally {
      setUpdatingSocial(false);
    }
  };

  // Form submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || redirecting) return;
    setErrorMsg("");
    setSuccessMsg("");

    if (!phone.trim()) {
      const err = "Vui lòng nhập số điện thoại khách hàng.";
      setErrorMsg(err);
      toast.warning(err, "Thiếu thông tin");
      return;
    }
    if (!name.trim()) {
      const err = "Vui lòng nhập họ và tên khách hàng.";
      setErrorMsg(err);
      toast.warning(err, "Thiếu thông tin");
      return;
    }

    // Mandatory: At least 1 of Instagram, Facebook or Zalo
    const cleanIg = instagram.trim();
    const cleanFb = facebook.trim();
    const cleanZalo = zalo.trim();
    if (!cleanIg && !cleanFb && !cleanZalo) {
      const err = "Vui lòng nhập tên tài khoản Facebook, Instagram hoặc Zalo (bắt buộc phải có ít nhất 1 trong 3).";
      setErrorMsg(err);
      toast.warning(err, "Thiếu tài khoản MXH");
      return;
    }

    if (!roomId) {
      const err = "Vui lòng chọn phòng trống.";
      setErrorMsg(err);
      toast.warning(err, "Chưa chọn phòng");
      return;
    }

    if (calculatedCheckoutAt <= calculatedCheckinAt) {
      const msg = "Thời gian trả phòng phải sau thời gian nhận phòng.";
      setErrorMsg(msg);
      toast.warning(msg, "Thời gian không hợp lệ");
      return;
    }

    if (!closingNote || closingNote.trim().length < 3) {
      const msg = "Vui lòng nhập 'Câu chốt với khách' (bắt buộc tối thiểu 3 ký tự để đối soát).";
      setErrorMsg(msg);
      toast.warning(msg, "Thiếu Câu chốt với khách");
      return;
    }

    if (bookingType === "custom") {
      if (customPrice <= 0) {
        const err = "Vui lòng nhập số tiền thanh toán cho đơn đặt phòng tuỳ chỉnh.";
        setErrorMsg(err);
        toast.warning(err, "Chưa nhập giá");
        return;
      }
    }

    if (isDeposit) {
      if (depositAmount <= 0) {
        const err = "Vui lòng nhập số tiền đặt cọc (lớn hơn 0).";
        setErrorMsg(err);
        toast.warning(err, "Chưa nhập tiền cọc");
        return;
      }
      if (currentPricing && depositAmount > currentPricing.totalPrice) {
        const err = "Số tiền cọc không được lớn hơn tổng giá trị đơn phòng.";
        setErrorMsg(err);
        toast.warning(err, "Tiền cọc không hợp lệ");
        return;
      }
      if (!depositDueDate.trim()) {
        const err = "Vui lòng chọn hạn thanh toán số tiền còn lại.";
        setErrorMsg(err);
        toast.warning(err, "Chưa chọn hạn nộp cọc");
        return;
      }
    }

    inFlightRef.current = true;
    let succeeded = false;
    try {
      setSubmitting(true);
      const payload = {
        roomId,
        phone: phone.trim(),
        name: name.trim(),
        instagram: cleanIg,
        facebook: cleanFb,
        zalo: cleanZalo,
        bookingType,
        checkinAt: calculatedCheckinAt.toISOString(),
        checkoutAt: calculatedCheckoutAt.toISOString(),
        earlyCheckinHours: calculatedEarlyHours,
        lateCheckoutHours: calculatedLateHours,
        numGuests,
        customPrice: bookingType === "custom" ? customPrice : 0,
        promotionId: bookingType === "custom" ? null : selectedPromotion?.id || null,
        promotionCode: bookingType === "custom" ? null : selectedPromotion?.code || null,
        discountAmount: bookingType === "custom" ? 0 : currentPricing?.discountAmount || 0,
        note: note.trim(),
        closingNote: closingNote.trim(),
        status: "confirmed",
        collection,
        paymentMethod,
        isDeposit,
        depositAmount: isDeposit ? depositAmount : 0,
        depositDueDate: isDeposit && depositDueDate ? depositDueDate : null,
      };

      const body = JSON.stringify(payload);
      intentRef.current = resolveIntentKey(intentRef.current, body, () => `adm.booking-create.${crypto.randomUUID()}`);
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": intentRef.current.key },
        body,
      });

      const data = (await res.json()) as any;
      if (!res.ok) {
        // Core rejected this attempt: the next submit is a new attempt with a fresh key.
        intentRef.current = null;
        const errorText = data.error || "Không thể tạo đặt phòng.";
        if (res.status === 409) {
          toast.warning(errorText, "Xung đột lịch & Giờ dọn phòng");
        } else {
          toast.error(errorText, "Lỗi tạo đặt phòng");
        }
        throw new Error(errorText);
      }

      const successNotice = isDeposit
        ? `Đã tạo đơn đặt cọc #${data.booking.id} cho ${name}! Đã ghi nhận cọc ${depositAmount.toLocaleString("vi-VN")}đ, hạn thu nốt ngày ${depositDueDate}.`
        : collection === "full"
          ? `Đã tạo mã đặt phòng #${data.booking.id} cho ${name} và ghi nhận đã thu ${Number(data.booking.paidAmount || 0).toLocaleString("vi-VN")}đ.`
          : `Đã tạo mã đặt phòng #${data.booking.id} cho ${name}. Chưa thu tiền — còn phải thu ${Number(data.booking.remainingAmount || 0).toLocaleString("vi-VN")}đ.`;
      if (data.paymentError) toast.warning(data.paymentError, "Chưa ghi được thanh toán");
      setSuccessMsg(`✅ ${successNotice} Đang chuyển hướng...`);
      toast.success(successNotice, isDeposit ? "Đặt cọc thành công" : "Tạo đơn thành công");
      notifyDataChanged("BOOKINGS_CHANGED");

      // The booking exists now: keep the form locked until the redirect instead of re-enabling submit.
      succeeded = true;
      setRedirecting(true);
      setTimeout(() => {
        router.push(`/dashboard?date=${calculatedCheckinAt.toISOString().slice(0, 10)}`);
      }, 1500);
    } catch (err: any) {
      setErrorMsg(err.message || "Đã xảy ra lỗi khi tạo đặt phòng.");
    } finally {
      inFlightRef.current = false;
      if (!succeeded) setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-4xl mx-auto space-y-6">
      {/* Alert Banners */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-center gap-2 animate-in fade-in">
          <span className="text-lg">⚠</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2 animate-in fade-in">
          <span className="text-lg">🎉</span>
          <span>{successMsg}</span>
        </div>
      )}

      {/* 1. Customer Information Card */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
        <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <span>👤</span> Thông tin khách hàng (Tích hợp Mini CDP)
          </h2>
          <span className="text-[11px] text-slate-500 font-medium">
            Tự động nhớ hồ sơ khách quen
          </span>
        </div>

        {/* Row 0: returning-guest search by FB / IG / Zalo name, full name or phone */}
        <CustomerSearchCombobox
          selected={foundMember}
          onSelect={handleMemberFound}
          undoLabel={guest.undoLabel}
          onUndo={guest.undoAutofill}
        />

        {/* Row 1: Phone + Name */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PhoneLookupField
            phone={phone}
            onChangePhone={(p) => {
              guest.setField("phone", p);
              setSocialUpdateFeedback(null);
            }}
            member={foundMember}
            onMemberFound={handleMemberFound}
            onMemberNotFound={handleMemberNotFound}
            onPhoneChanged={guest.phoneChanged}
          />

          <Input
            label="Họ và tên khách hàng"
            required
            placeholder="Nguyễn Văn A"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        {/* Row 2: Instagram + Facebook + Zalo (Mandatory 1 in 3) */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <span>📱</span> Tài khoản Mạng Xã Hội
              <span className="text-rose-500 font-bold text-sm">*</span>
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                Bắt buộc có ít nhất 1 trong 3
              </span>
              {foundMember && (
                <button
                  type="button"
                  onClick={handleDirectUpdateSocial}
                  disabled={updatingSocial || (!instagram.trim() && !facebook.trim() && !zalo.trim())}
                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-0.5 rounded-lg border border-emerald-200 transition-all flex items-center gap-1 active:scale-95 disabled:opacity-40"
                  title="Lưu cập nhật FB/Insta/Zalo vào hồ sơ khách quen theo SĐT ngay lập tức"
                >
                  {updatingSocial ? "⏳ Đang lưu..." : "💾 Cập nhật hồ sơ khách"}
                </button>
              )}
            </div>
          </div>

          {socialUpdateFeedback && (
            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-1.5 animate-in fade-in duration-200">
              <span>✅</span>
              <span>{socialUpdateFeedback}</span>
            </div>
          )}

          {foundMember && (
            <div className="text-[11px] text-slate-600 flex items-center gap-1.5 bg-white p-2 rounded-lg border border-slate-200">
              <span>ℹ️</span>
              <span>
                Khách quen: Bạn có thể thay đổi FB/Insta/Zalo bên dưới. Hệ thống sẽ cập nhật theo SĐT khi tạo đơn hoặc bấm &quot;Cập nhật hồ sơ khách&quot;.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tài khoản Instagram
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-slate-400 font-mono">
                  @
                </span>
                <input
                  type="text"
                  placeholder="everyinn.hotel"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value.replace(/^@/, ""))}
                  className="w-full rounded-xl bg-white border border-slate-300 pl-7 pr-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 font-medium shadow-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tài khoản Facebook
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-blue-600 font-bold">
                  f
                </span>
                <input
                  type="text"
                  placeholder="Tên Facebook hoặc link"
                  value={facebook}
                  onChange={(e) => setFacebook(e.target.value)}
                  className="w-full rounded-xl bg-white border border-slate-300 pl-7 pr-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 font-medium shadow-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tài khoản Zalo
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-sky-600 font-bold">
                  Z
                </span>
                <input
                  type="text"
                  placeholder="SĐT hoặc tên Zalo"
                  value={zalo}
                  onChange={(e) => setZalo(e.target.value)}
                  className="w-full rounded-xl bg-white border border-slate-300 pl-7 pr-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 font-medium shadow-xs"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Booking Type & Time Specs (With Room Selection At Bottom) */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <BookingTypeTabs selectedType={bookingType} onChangeType={changeType} />

          {/* Guest Count Selector (Haven max 2, Signature max 4) */}
          {selectedRoom && (
            <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 shrink-0">
              <span className="text-xs font-bold text-slate-700">👥 Số khách:</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4].map((g) => {
                  const disabled = g > selectedRoom.max_guests;
                  const active = numGuests === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      disabled={disabled}
                      onClick={() => setNumGuests(g)}
                      title={
                        disabled
                          ? `Hạng phòng ${selectedRoom.room_class.toUpperCase()} chỉ nhận tối đa ${selectedRoom.max_guests} khách`
                          : g > 2
                          ? `${g} khách (Phụ thu +${((g - 2) * 150).toLocaleString("vi-VN")}k/đêm)`
                          : `${g} khách (Tiêu chuẩn)`
                      }
                      className={`w-10 h-10 sm:w-8 sm:h-7 rounded-lg text-xs font-bold transition-all ${
                        active
                          ? "bg-emerald-600 text-white shadow-xs"
                          : disabled
                          ? "bg-slate-100 text-slate-300 cursor-not-allowed"
                          : "bg-white text-slate-700 border border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] text-slate-500">
                (Tối đa {selectedRoom.max_guests} khách)
              </span>
            </div>
          )}
        </div>

        {/* Conditional Time Fields */}
        {bookingType === "hourly" && (
          <HourlyFields
            checkinDate={hourlyDate}
            checkinHour={hourlyCheckinHour}
            durationHours={hourlyDuration}
            hourlySlots={hourlySlots}
            cappingWarning={rawPricing?.cappingWarning}
            onSwitchBookingType={(target) => changeType(target)}
            onChangeDate={setHourlyDate}
            onChangeHour={setHourlyCheckinHour}
            onChangeDuration={setHourlyDuration}
          />
        )}

        {bookingType === "overnight" && (
          <OvernightFields
            checkinDate={overnightDate}
            startHour={overnightStartHour}
            earlyCheckinHours={overnightEarlyHours}
            lateCheckoutHours={overnightLateHours}
            onChangeDate={setOvernightDate}
            onChangeStartHour={setOvernightStartHour}
            onChangeEarlyCheckin={setOvernightEarlyHours}
            onChangeLateCheckout={setOvernightLateHours}
          />
        )}

        {bookingType === "dayuse" && (
          <DayUseFields
            checkinDate={dayuseDate}
            nights={dayuseNights}
            earlyCheckinHours={dayuseEarlyHours}
            lateCheckoutHours={dayuseLateHours}
            onChangeDate={setDayuseDate}
            onChangeNights={setDayuseNights}
            onChangeEarlyCheckin={setDayuseEarlyHours}
            onChangeLateCheckout={setDayuseLateHours}
            onSwitchToCustom={() => {
              setCustomCheckinDate(dayuseDate);
              setCustomCheckinTime(
                `${String(Math.max(6, 15 - dayuseEarlyHours)).padStart(2, "0")}:00`
              );
              const outD = new Date(`${dayuseDate}T00:00:00`);
              outD.setDate(outD.getDate() + dayuseNights);
              setCustomCheckoutDate(outD.toISOString().slice(0, 10));
              setCustomCheckoutTime(
                `${String(Math.min(20, 12 + dayuseLateHours)).padStart(2, "0")}:00`
              );
              if (rawPricing) setCustomPrice(rawPricing.totalPrice);
              changeType("custom");
            }}
          />
        )}

        {bookingType === "custom" && (
          <CustomFields
            checkinDate={customCheckinDate}
            checkinTime={customCheckinTime}
            checkoutDate={customCheckoutDate}
            checkoutTime={customCheckoutTime}
            customPrice={customPrice}
            onChangeCheckinDate={setCustomCheckinDate}
            onChangeCheckinTime={setCustomCheckinTime}
            onChangeCheckoutDate={setCustomCheckoutDate}
            onChangeCheckoutTime={setCustomCheckoutTime}
            onChangeCustomPrice={setCustomPrice}
          />
        )}

        {/* Relocated: Room Selection (Interactive Cards with Distinct Colors) */}
        <div className="pt-3 border-t border-slate-100">
          <RoomSelectorCards
            rooms={initialRooms}
            selectedRoomId={roomId}
            onSelectRoom={setRoomId}
            lockedRooms={lockedRooms}
          />
        </div>

        {/* Section: Notes & Final Confirmation */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start pt-2 border-t border-slate-100">
          {/* Closing Note / Agreement with Guest (MANDATORY) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-amber-800 uppercase tracking-wide flex items-center gap-1.5">
              <span>💬</span>
              <span>Câu chốt với khách (Thỏa thuận đặt phòng)</span>
              <span className="text-rose-600 font-black">* Bắt buộc</span>
            </label>
            <textarea
              rows={2}
              required
              value={closingNote}
              onChange={(e) => setClosingNote(e.target.value)}
              placeholder="BẮT BUỘC NHẬP — VD: Khách chốt phòng 201 qua Zalo, nhận 22h trả 10h, đã cọc 300k VCB..."
              className="w-full rounded-xl bg-amber-50/50 border border-amber-300 px-3.5 py-2.5 text-sm text-amber-950 placeholder-slate-400 focus:outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-600/20 shadow-xs"
            />
          </div>

          {/* Receptionist Internal Note (Optional) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
              Ghi chú nội bộ của lễ tân (Tùy chọn)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú thêm: khách cần trang trí sinh nhật, dọn phòng kỹ..."
              className="w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 shadow-xs"
            />
          </div>
        </div>
      </div>

      {/* Promotion Selector — not for a custom booking (owner rule 2026-12-14) */}
      {bookingType === "custom" && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">Đơn tuỳ chỉnh không áp mã ưu đãi — giá nhập vào là giá cuối của đơn.</p>
      )}
      {selectedRoom && rawPricing && bookingType !== "custom" && (
        <PromotionSelector
          roomClass={selectedRoom.room_class}
          roomId={selectedRoom.id}
          bookingType={bookingType}
          checkinAt={calculatedCheckinAt}
          checkoutAt={calculatedCheckoutAt}
          basePrice={rawPricing.basePrice}
          rawSubtotal={rawPricing.basePrice}
          hasHolidaySurcharge={rawPricing.holidaySurcharge > 0}
          memberTier={(foundMember?.loyalty_tier as LoyaltyTier) || (foundMember?.loyaltyTier as LoyaltyTier) || "new"}
          selectedPromotion={selectedPromotion}
          onSelectPromotion={(promo, amount) => {
            setSelectedPromotion(promo);
            setDiscountAmount(amount);
          }}
        />
      )}

      {/* 3. Money collected + Deposit Configuration */}
      <CollectionSection mode={collection} onChangeMode={setCollection} method={paymentMethod} onChangeMethod={setPaymentMethod} />
      <DepositSection
        isDeposit={isDeposit}
        onToggleDeposit={setIsDeposit}
        depositAmount={depositAmount}
        onChangeDepositAmount={setDepositAmount}
        depositDueDate={depositDueDate}
        onChangeDepositDueDate={setDepositDueDate}
        totalPrice={currentPricing?.totalPrice || 0}
        checkinDateStr={calculatedCheckinAt ? vnDateOf(calculatedCheckinAt) : defaultDate}
      />

      {/* 4. Price & Booking Summary Card */}
      {currentPricing && (
        <PriceSummaryCard
          pricing={currentPricing}
          selectedRoom={selectedRoom}
          numGuests={numGuests}
          promotionName={selectedPromotion?.name}
          isDeposit={isDeposit}
          depositAmount={depositAmount}
          remainingAmount={Math.max(0, currentPricing.totalPrice - depositAmount)}
          depositDueDate={depositDueDate}
          guestInfo={{
            name,
            phone,
            instagram,
            facebook,
            zalo,
            memberTier: foundMember?.loyalty_tier || foundMember?.loyaltyTier,
          }}
          stayDetails={{
            bookingType,
            checkinAt: calculatedCheckinAt,
            checkoutAt: calculatedCheckoutAt,
            earlyHours: calculatedEarlyHours,
            lateHours: calculatedLateHours,
            closingNote,
          }}
        />
      )}

      {/* 5. Action Buttons */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <Button
          type="button"
          variant="secondary"
          size="lg"
          onClick={() => router.push("/dashboard")}
        >
          Hủy — Về Bảng Phòng
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          isLoading={submitting || redirecting}
          disabled={redirecting}
          leftIcon={<span>{isDeposit ? "🔒" : "✅"}</span>}
        >
          {isDeposit
            ? `Xác Nhận Đặt Cọc & Giữ Phòng (Đã thu ${depositAmount.toLocaleString("vi-VN")}đ)`
            : collection === "full"
              ? "Xác Nhận Tạo Đặt Phòng (Đã thu đủ)"
              : "Xác Nhận Tạo Đặt Phòng (Chưa thu tiền)"}
        </Button>
      </div>
    </form>
  );
};
