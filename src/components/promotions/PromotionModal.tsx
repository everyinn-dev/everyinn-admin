"use client";

import React, { useMemo, useState } from "react";
import {
  Promotion,
  PromotionCampaign,
  PromotionCategory,
  PromotionExclusionRule,
  DiscountType,
} from "@/types/promotions";
import { BlackoutPicker, ExclusionMatrix } from "./PromotionExclusions";
import { ImpactConfirm, type ImpactRequest } from "./ImpactConfirm";
import { promotionSummary, promotionWarnings, type PromotionDraft } from "@/lib/promotionSummary";
import {
  GUEST_TRANSLATION_LOCALES,
  initPromotionTranslationDrafts,
  serializePromotionTranslations,
  type PromotionTranslationDraft,
} from "@/lib/guestLocales";
import { BookingType, LoyaltyTier, RoomClass } from "@/types";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { useAdminStaff } from "../layout/AdminShell";
import { useRooms } from "@/lib/useRooms";
import { branchLabel } from "@/lib/roomClasses";

interface PromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  promotion: Promotion | null;
  categories: PromotionCategory[];
  /** PC-1: campaigns the promotion can belong to (not archived) */
  campaigns?: PromotionCampaign[];
  /** PC-1: preselect this group on a new promotion ("+ Ưu đãi" inside a group) */
  defaultCampaignId?: string | null;
  /** PC-2: "Nhân bản" — a new promotion prefilled from this one */
  template?: Promotion | null;
  /** PC-2: other promotions, for the overlap warning */
  allPromotions?: Promotion[];
  onSaved: () => void;
}

const ALL_CLASSES: RoomClass[] = ["haven", "signature", "premier"];
const SEASONAL_CATEGORY = "cat_seasonal";
const todayVn = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const plusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const endOfMonth = (ymd: string) => {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
};

const ROOM_CLASS_OPTIONS: { id: RoomClass; label: string }[] = [
  { id: "haven", label: "Haven (16m²)" },
  { id: "signature", label: "Signature (24m²)" },
  { id: "premier", label: "Premier (35–40m²)" },
];

const BOOKING_TYPE_OPTIONS: { id: BookingType; label: string }[] = [
  { id: "hourly", label: "Theo Giờ" },
  { id: "overnight", label: "Qua Đêm" },
  { id: "dayuse", label: "Theo Ngày" },
  { id: "custom", label: "Tuỳ Chỉnh" },
];

const LOYALTY_TIER_OPTIONS: { id: LoyaltyTier; label: string; icon: string }[] = [
  { id: "new", label: "Khách Mới", icon: "🌱" },
  { id: "bronze", label: "Bronze (≥500k)", icon: "🥉" },
  { id: "silver", label: "Silver (≥3tr/5đơn)", icon: "🥈" },
  { id: "gold", label: "Gold (≥8tr/10đơn)", icon: "🥇" },
];

const DAYS_OF_WEEK = [
  { val: 1, label: "T2" },
  { val: 2, label: "T3" },
  { val: 3, label: "T4" },
  { val: 4, label: "T5" },
  { val: 5, label: "T6" },
  { val: 6, label: "T7" },
  { val: 0, label: "CN" },
];

export const PromotionModal: React.FC<PromotionModalProps> = ({
  isOpen,
  onClose,
  promotion,
  categories,
  campaigns = [],
  defaultCampaignId = null,
  template = null,
  allPromotions = [],
  onSaved,
}) => {
  const toast = useToast();
  // RP-3: "Phòng áp dụng" only with ROOM_PRICING_ENABLED; rooms are loaded only then
  const roomPricingUi = Boolean(useAdminStaff()?.roomPricingEnabled);
  const rooms = useRooms(roomPricingUi && isOpen);
  const [roomIds, setRoomIds] = useState<string[]>([]);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType>("percentage");
  const [discountValue, setDiscountValue] = useState<number | string>(10);
  const [maxDiscountAmount, setMaxDiscountAmount] = useState<number | string>("");
  const [minOrderAmount, setMinOrderAmount] = useState<number | string>(0);

  // Conditions
  const [roomClasses, setRoomClasses] = useState<RoomClass[]>(ALL_CLASSES);
  const [bookingTypes, setBookingTypes] = useState<BookingType[]>([
    "hourly",
    "overnight",
    "dayuse",
    "custom",
  ]);
  const [loyaltyTiers, setLoyaltyTiers] = useState<LoyaltyTier[]>([
    "new",
    "bronze",
    "silver",
    "gold",
  ]);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);

  // Date validity (always visible; seasonal promotions need an end date)
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Usage Limit & v2.0 OTA Controls
  const [hasUsageLimit, setHasUsageLimit] = useState(false);
  const [usageLimit, setUsageLimit] = useState<number | string>("");
  const [maxUsesPerGuest, setMaxUsesPerGuest] = useState<number | string>("");
  const [minNights, setMinNights] = useState<number | string>(1);
  const [bookingWindowStart, setBookingWindowStart] = useState("");
  const [bookingWindowEnd, setBookingWindowEnd] = useState("");
  const [blackoutDates, setBlackoutDates] = useState<string[]>([]);
  const [isStackableWithHoliday, setIsStackableWithHoliday] = useState(true);
  // PC-1
  const [campaignId, setCampaignId] = useState<string>("");
  const [isStackable, setIsStackable] = useState(false);
  const [exclusionRules, setExclusionRules] = useState<PromotionExclusionRule[]>([]);
  const [isPublic, setIsPublic] = useState(false);
  // MKT-3a: extensible multi-language copy for international landing pages
  const [trTab, setTrTab] = useState<string>(GUEST_TRANSLATION_LOCALES[0]?.code ?? "en");
  const [trDrafts, setTrDrafts] = useState<Record<string, PromotionTranslationDraft>>(() => initPromotionTranslationDrafts());

  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [prevPromotionKey, setPrevPromotionKey] = useState<string | null>(null);
  const currentPromotionKey = isOpen ? (promotion ? promotion.id : template ? `copy-${template.id}` : "new") : null;
  const [impactReq, setImpactReq] = useState<ImpactRequest | null>(null);

  if (currentPromotionKey !== prevPromotionKey) {
    setPrevPromotionKey(currentPromotionKey);
    const src = promotion ?? template;
    if (src) {
      setName(promotion ? src.name || "" : `${src.name} (bản sao)`);
      setCode(promotion ? src.code || "" : ""); // a copy needs its own code
      setCategoryId(src.category_id || (categories[0]?.id || ""));
      setDescription(src.description || "");
      setDiscountType(src.discount_type || "percentage");
      setDiscountValue(src.discount_value || 0);
      setMaxDiscountAmount(src.max_discount_amount ?? "");
      setMinOrderAmount(src.min_order_amount ?? 0);
      setRoomClasses(src.applicable_room_classes?.length ? src.applicable_room_classes : ALL_CLASSES);
      setRoomIds(src.applicable_room_ids || []);
      setBookingTypes(src.applicable_booking_types || ["hourly", "overnight", "dayuse", "custom"]);
      setLoyaltyTiers(src.applicable_loyalty_tiers || ["new", "bronze", "silver", "gold"]);
      setDaysOfWeek(src.applicable_days_of_week || [0, 1, 2, 3, 4, 5, 6]);
      setStartDate(src.start_date || "");
      setEndDate(src.end_date || "");
      setHasUsageLimit(src.usage_limit !== null && src.usage_limit !== undefined);
      setUsageLimit(src.usage_limit ?? "");
      setMaxUsesPerGuest(src.max_uses_per_guest ?? "");
      setMinNights(src.min_nights ?? 1);
      setBookingWindowStart(src.booking_window_start || "");
      setBookingWindowEnd(src.booking_window_end || "");
      setBlackoutDates(src.blackout_dates || []);
      setIsStackableWithHoliday(src.is_stackable_with_holiday !== 0);
      setCampaignId(src.campaign_id || "");
      setIsStackable(src.is_stackable === 1);
      setExclusionRules(src.exclusion_rules || []);
      setTrDrafts(initPromotionTranslationDrafts(src.translations));
      setTrTab(GUEST_TRANSLATION_LOCALES[0]?.code ?? "en");
      setIsPublic(src.is_public === 1);
      setIsActive(src.is_active === 1);
    } else {
      setName("");
      setCode("");
      setCategoryId(categories[0]?.id || "");
      setDescription("");
      setDiscountType("percentage");
      setDiscountValue(10);
      setMaxDiscountAmount(""); // no cap unless the manager sets one (was a silent 100.000đ)
      setMinOrderAmount(0);
      setRoomClasses(ALL_CLASSES);
      setRoomIds([]);
      setBookingTypes(["hourly", "overnight", "dayuse", "custom"]);
      setLoyaltyTiers(["new", "bronze", "silver", "gold"]);
      setDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
      setStartDate("");
      setEndDate("");
      setHasUsageLimit(false);
      setUsageLimit("");
      setMaxUsesPerGuest("");
      setMinNights(1);
      setBookingWindowStart("");
      setBookingWindowEnd("");
      setBlackoutDates([]);
      setIsStackableWithHoliday(true); // HS-1 (owner 2026-12-05): a promotion applies on holidays unless it excludes them
      setCampaignId(defaultCampaignId || "");
      setIsStackable(false);
      setExclusionRules([]);
      setTrDrafts(initPromotionTranslationDrafts());
      setTrTab(GUEST_TRANSLATION_LOCALES[0]?.code ?? "en");
      setIsPublic(false);
      setIsActive(true);
    }
  }

  const toggleRoomClass = (rc: RoomClass) => {
    // RP-3: deselecting a class drops its rooms from the room selection
    if (roomClasses.includes(rc) && roomClasses.length > 1) {
      setRoomIds((prev) => prev.filter((id) => rooms.find((r) => r.id === id)?.room_class !== rc));
    }
    setRoomClasses((prev) =>
      prev.includes(rc) ? (prev.length > 1 ? prev.filter((r) => r !== rc) : prev) : [...prev, rc]
    );
  };

  // RP-3: rooms of the selected classes, grouped by branch
  const roomGroups = useMemo(() => {
    const groups = new Map<string, typeof rooms>();
    for (const r of rooms) {
      if (!roomClasses.includes(r.room_class)) continue;
      const key = r.property_id ?? "";
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    return [...groups.entries()];
  }, [rooms, roomClasses]);

  const toggleRoomId = (id: string) => {
    setRoomIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleBookingType = (bt: BookingType) => {
    setBookingTypes((prev) =>
      prev.includes(bt) ? (prev.length > 1 ? prev.filter((b) => b !== bt) : prev) : [...prev, bt]
    );
  };

  const toggleLoyaltyTier = (tier: LoyaltyTier) => {
    setLoyaltyTiers((prev) =>
      prev.includes(tier) ? (prev.length > 1 ? prev.filter((t) => t !== tier) : prev) : [...prev, tier]
    );
  };

  const toggleDayOfWeek = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const campaignOf = campaigns.find((c) => c.id === campaignId) ?? null;
  // PC-2: plain-language summary + warnings, recomputed as the form changes
  const draftForSummary: PromotionDraft = {
    name,
    discountType,
    discountValue: Number(discountValue) || 0,
    maxDiscountAmount: maxDiscountAmount === "" ? null : Number(maxDiscountAmount),
    roomClasses,
    roomIds,
    bookingTypes,
    daysOfWeek,
    startDate: startDate || null,
    endDate: endDate || null,
    blackoutDates,
    exclusionRules,
    minNights: Math.max(1, Number(minNights) || 1),
    isStackableWithHoliday,
    isStackable,
    isPublic,
    isActive: isActive && (!campaignOf || campaignOf.isActive),
  };
  const summaryText = promotionSummary(draftForSummary);
  const warnings = promotionWarnings(
    draftForSummary,
    todayVn(),
    allPromotions.map((o) => ({
      id: o.id,
      name: o.name,
      roomClasses: o.applicable_room_classes,
      bookingTypes: o.applicable_booking_types,
      daysOfWeek: o.applicable_days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
      startDate: o.start_date,
      endDate: o.end_date,
      isStackable: o.is_stackable === 1,
      isPublic: o.is_public === 1,
      isActive: o.is_active === 1 && o.campaign_active !== false,
    })),
    promotion?.id,
  );
  const blockingErrors = warnings.filter((w) => w.level === "error");
  const today = todayVn();
  const datePresets: { label: string; from: string; to: string }[] = [
    { label: "7 ngày", from: today, to: plusDays(today, 6) },
    { label: "Hết tháng", from: today, to: endOfMonth(today) },
    { label: "Hết năm", from: today, to: `${today.slice(0, 4)}-12-31` },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.warning("Vui lòng nhập tên chương trình ưu đãi.", "Thiếu tên");
      return;
    }
    if (!categoryId) {
      toast.warning("Vui lòng chọn danh mục loại ưu đãi.", "Thiếu danh mục");
      return;
    }
    const val = Number(discountValue);
    if (isNaN(val) || val <= 0) {
      toast.warning("Giá trị giảm giá phải lớn hơn 0.", "Giá trị không hợp lệ");
      return;
    }
    if (discountType === "percentage" && val > 100) {
      toast.warning("Tỷ lệ giảm theo % không được vượt quá 100%.", "Lỗi phần trăm");
      return;
    }
    // seasonal promotions must end (an open-ended "seasonal" offer was easy to forget)
    if (categoryId === SEASONAL_CATEGORY && !endDate) {
      toast.warning("Ưu đãi theo mùa cần có ngày kết thúc.", "Thiếu ngày kết thúc");
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      toast.warning("Ngày bắt đầu phải trước ngày kết thúc.", "Ngày không hợp lệ");
      return;
    }

    if (blockingErrors.length > 0) {
      toast.warning(blockingErrors[0]!.message, "Chưa lưu được");
      return;
    }
    if (promotion) {
      // PC-2: editing a live promotion → show what the change touches first
      setImpactReq({
        kind: "promotion",
        id: promotion.id,
        title: `Lưu thay đổi "${name.trim()}"`,
        summary: summaryText,
        confirmLabel: "Lưu thay đổi",
        onConfirm: () => save(val),
      });
      return;
    }
    await save(val);
  };

  const save = async (val: number) => {
    try {
      setSubmitting(true);
      const payload = {
        name: name.trim(),
        code: code.trim() ? code.trim().toUpperCase() : null,
        category_id: categoryId,
        description: description.trim() || null,
        discount_type: discountType,
        discount_value: val,
        max_discount_amount:
          discountType === "percentage" && maxDiscountAmount !== ""
            ? Number(maxDiscountAmount)
            : null,
        min_order_amount: Number(minOrderAmount) || 0,
        applicable_room_classes: roomClasses,
        // RP-3: sent only with the flag on, so the old modal never touches Core's room limit
        ...(roomPricingUi
          ? {
              applicable_room_ids: roomIds.filter((id) => {
                const room = rooms.find((r) => r.id === id);
                return !room || roomClasses.includes(room.room_class);
              }),
            }
          : {}),
        applicable_booking_types: bookingTypes,
        applicable_loyalty_tiers: loyaltyTiers,
        applicable_days_of_week: daysOfWeek,
        start_date: startDate || null,
        end_date: endDate || null,
        booking_window_start: bookingWindowStart || null,
        booking_window_end: bookingWindowEnd || null,
        min_nights: Math.max(1, Number(minNights) || 1),
        blackout_dates: blackoutDates,
        // PC-1
        campaign_id: campaignId || null,
        is_stackable: isStackable ? 1 : 0,
        exclusion_rules: exclusionRules.filter((r) => r.bookingTypes.some((t) => bookingTypes.includes(t))),
        translations: serializePromotionTranslations(trDrafts, promotion?.translations),
        is_stackable_with_holiday: isStackableWithHoliday ? 1 : 0,
        is_public: isPublic ? 1 : 0,
        usage_limit: hasUsageLimit && usageLimit !== "" ? Number(usageLimit) : null,
        max_uses_per_guest: maxUsesPerGuest !== "" ? Number(maxUsesPerGuest) : null,
        is_active: isActive ? 1 : 0,
        expectedVersion: promotion?.version,
      };

      const url = promotion ? `/api/promotions/${promotion.id}` : "/api/promotions";
      const method = promotion ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as any;
      if (!res.ok) {
        if (res.status === 409) {
          toast.warning("Chương trình ưu đãi đã được sửa đổi bởi người khác. Đang tải lại...", "Xung đột dữ liệu (409)");
          onSaved();
          onClose();
          return;
        }
        throw new Error(data.error || "Không thể lưu chương trình ưu đãi.");
      }

      toast.success(
        `${promotion ? "Đã lưu" : "Đã tạo"} "${name.trim()}". ${isPublic && isActive ? "Khách trên web và AI thấy trong ≤ 1 phút." : isActive ? "Áp dụng khi nhập mã / nhân viên chọn." : "Đang tắt — chưa áp dụng."}`,
        "Thành công"
      );
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Lỗi khi lưu chương trình ưu đãi.", "Lỗi hệ thống");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={promotion ? "Chỉnh Sửa Chương Trình Ưu Đãi" : "Tạo Chương Trình Ưu Đãi Mới"}
      maxWidth="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5 text-slate-800">
        {/* Section 1: Basic Info */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <Input
              label="Tên Chương Trình Ưu Đãi *"
              placeholder="VD: Mùa Thu Vàng - Giảm 10%, Đặc Quyền Gold 15%..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <Input
              label="Mã Voucher (Code)"
              placeholder="VD: THUVANG10"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
              hint="Viết hoa, không dấu (Tùy chọn)"
            />
          </div>
        </div>

        {/* Category & Description */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
              Loại Ưu Đãi *
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-900 shadow-xs focus:outline-none focus:border-emerald-600"
              required
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">
              Mô Tả & Thể Lệ Chương Trình
            </label>
            <input
              type="text"
              placeholder="VD: Áp dụng ngày trong tuần từ T2-T5 cho mọi hạng phòng..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs text-slate-900 shadow-xs focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* MKT-3a: Extensible Airbnb-style multi-language inputs for international landing pages */}
        {GUEST_TRANSLATION_LOCALES.length > 0 && (() => {
          const activeLoc = GUEST_TRANSLATION_LOCALES.find((l) => l.code === trTab) ?? GUEST_TRANSLATION_LOCALES[0]!;
          const curDraft = trDrafts[activeLoc.code] ?? { name: "", description: "" };
          const appliesToDayuse = bookingTypes.includes("dayuse");
          return (
            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  🌐 Bản dịch hiển thị trên Landing quốc tế (Tùy chọn)
                </span>
                <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-white border border-slate-200" role="tablist" aria-label="Ngôn ngữ bản dịch ưu đãi">
                  {GUEST_TRANSLATION_LOCALES.map((loc) => {
                    const d = trDrafts[loc.code];
                    const filled = Boolean(d?.name.trim() || d?.description.trim());
                    const selected = activeLoc.code === loc.code;
                    return (
                      <button
                        key={loc.code}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setTrTab(loc.code)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                          selected ? "bg-sky-600 text-white shadow-2xs" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <span>{loc.label}</span>
                        {filled && (
                          <span className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] font-extrabold ${selected ? "bg-white/25 text-white" : "bg-emerald-100 text-emerald-700"}`}>
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!appliesToDayuse && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  ℹ️ Ưu đãi này không chọn hình thức <strong>Theo Ngày</strong>, nên sẽ tự động ẩn trên các trang ngôn ngữ quốc tế (chỉ bán Phòng Ngày 15:00 – 12:00).
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Tên ưu đãi ({activeLoc.label})
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    placeholder={activeLoc.promoNamePlaceholder}
                    value={curDraft.name}
                    onChange={(e) =>
                      setTrDrafts((prev) => ({
                        ...prev,
                        [activeLoc.code]: { ...(prev[activeLoc.code] ?? { name: "", description: "" }), name: e.target.value.slice(0, 160) },
                      }))
                    }
                    className="w-full rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Mô tả ngắn ({activeLoc.label})
                  </label>
                  <input
                    type="text"
                    maxLength={1000}
                    placeholder={activeLoc.promoDescPlaceholder}
                    value={curDraft.description}
                    onChange={(e) =>
                      setTrDrafts((prev) => ({
                        ...prev,
                        [activeLoc.code]: { ...(prev[activeLoc.code] ?? { name: "", description: "" }), description: e.target.value.slice(0, 1000) },
                      }))
                    }
                    className="w-full rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Để trống nếu muốn trang quốc tế tự hiển thị nhãn ưu đãi chuẩn theo mức giảm giá đã cài đặt.
              </p>
            </div>
          );
        })()}

        {/* PC-1: campaign (Admin grouping; never shown to guests) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Chiến dịch</label>
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2.5 text-xs font-bold text-slate-900 shadow-xs focus:outline-none focus:border-emerald-600"
            >
              <option value="">— Không thuộc chiến dịch —</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.isActive ? "🟢" : "⏸️"} {c.name}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] text-slate-500 sm:pt-6">
            Chiến dịch gom các ưu đãi cùng đợt, bật/tắt một lần; chiến dịch “hiện trên landing” là thẻ ưu đãi trên landing, điều khoản được liệt kê tự động từ ưu đãi này. Ngày áp dụng đặt ở từng ưu đãi.
          </p>
        </div>

        {/* Section 2: Discount Mechanism */}
        <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/90 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-900 uppercase tracking-wide flex items-center gap-1.5">
              <span>💰</span>
              <span>Cơ Chế Chiết Khấu Giảm Giá</span>
            </span>

            {/* Toggle Discount Type */}
            <div className="flex items-center bg-white rounded-lg p-0.5 border border-emerald-300 shadow-2xs">
              <button
                type="button"
                onClick={() => setDiscountType("percentage")}
                className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                  discountType === "percentage"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Giảm theo %
              </button>
              <button
                type="button"
                onClick={() => setDiscountType("fixed_amount")}
                className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                  discountType === "fixed_amount"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Giảm tiền cố định (VNĐ)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {discountType === "percentage" ? "Mức giảm (%) *" : "Số tiền giảm (VNĐ) *"}
              </label>
              <input
                type="number"
                min="1"
                max={discountType === "percentage" ? 100 : undefined}
                step={discountType === "percentage" ? 1 : "any"}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                placeholder={discountType === "percentage" ? "VD: 10, 15, 20" : "VD: 50000"}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm font-mono font-bold text-emerald-700 shadow-xs focus:outline-none focus:border-emerald-600"
                required
              />
            </div>

            {discountType === "percentage" && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Giảm tối đa (VNĐ)
                </label>
                <input
                  type="number"
                  step="any"
                  value={maxDiscountAmount}
                  onChange={(e) => setMaxDiscountAmount(e.target.value)}
                  placeholder="Để trống nếu không giới hạn"
                  className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm font-mono font-bold text-slate-800 shadow-xs focus:outline-none focus:border-emerald-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Đơn tối thiểu (VNĐ)
              </label>
              <input
                type="number"
                step="any"
                value={minOrderAmount}
                onChange={(e) => setMinOrderAmount(e.target.value)}
                placeholder="0 = Không yêu cầu"
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm font-mono font-bold text-slate-800 shadow-xs focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Seasonal & Time Validity */}
        <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/90 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-amber-900 uppercase tracking-wide flex items-center gap-1.5">
              <span>🍂</span>
              <span>Thời gian áp dụng (theo ngày nhận phòng / từng đêm)</span>
            </span>
            <div className="flex items-center gap-1.5 text-[11px]">
              {datePresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setStartDate(p.from);
                    setEndDate(p.to);
                  }}
                  className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                }}
                className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-500 font-semibold hover:bg-slate-50"
              >
                Không giới hạn
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3 [&>*]:min-w-0">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Từ ngày</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 shadow-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Đến ngày {categoryId === SEASONAL_CATEGORY ? <span className="text-rose-600">*</span> : null}
              </label>
              <input
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 shadow-xs"
              />
            </div>
          </div>
          <p className="text-[11px] text-amber-800 font-medium">
            {!startDate && !endDate ? "✨ Áp dụng không giới hạn ngày." : `Áp dụng ${startDate ? `từ ${startDate.split("-").reverse().join("/")}` : ""} ${endDate ? `đến hết ${endDate.split("-").reverse().join("/")}` : "không có ngày kết thúc"}.`}
            {campaignOf ? ` Thuộc chiến dịch "${campaignOf.name}"${campaignOf.isActive ? "" : " (chiến dịch đang tắt — ưu đãi chưa áp dụng)"}.` : ""}
          </p>

          {/* Days of week */}
          <div className="pt-2 border-t border-amber-200/60 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">Ngày trong tuần áp dụng:</label>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDaysOfWeek([0, 1, 2, 3, 4, 5, 6])}
                  className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  Cả tuần
                </button>
                <button
                  type="button"
                  onClick={() => setDaysOfWeek([1, 2, 3, 4])}
                  className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  T2 - T5
                </button>
                <button
                  type="button"
                  onClick={() => setDaysOfWeek([5, 6, 0])}
                  className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  T6 - CN
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {DAYS_OF_WEEK.map((d) => {
                const selected = daysOfWeek.includes(d.val);
                return (
                  <button
                    key={d.val}
                    type="button"
                    onClick={() => toggleDayOfWeek(d.val)}
                    className={`w-9 h-8 rounded-lg text-xs font-bold transition-all border ${
                      selected
                        ? "bg-amber-600 text-white border-amber-700 shadow-xs"
                        : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Section 4: Target Audience (Loyalty Tiers) */}
        <div className="p-3.5 rounded-xl bg-purple-50/60 border border-purple-200/90 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-900 uppercase tracking-wide flex items-center gap-1.5">
              <span>👑</span>
              <span>Đặc Quyền Hạng Thành Viên Mini CDP</span>
            </span>

            <button
              type="button"
              onClick={() =>
                setLoyaltyTiers(
                  loyaltyTiers.length === 4 ? ["gold"] : ["new", "bronze", "silver", "gold"]
                )
              }
              className="text-[11px] font-bold text-purple-700 hover:underline"
            >
              {loyaltyTiers.length === 4 ? "Chỉ chọn Gold" : "Chọn tất cả"}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {LOYALTY_TIER_OPTIONS.map((tier) => {
              const selected = loyaltyTiers.includes(tier.id);
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => toggleLoyaltyTier(tier.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    selected
                      ? "bg-purple-600 text-white border-purple-700 shadow-xs font-bold"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-purple-50/40"
                  }`}
                >
                  <div className="text-sm">{tier.icon}</div>
                  <div className="text-xs font-bold mt-0.5">{tier.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 5: Room & Booking Type Conditions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Room Class */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wide block">
              Hạng phòng áp dụng:
            </label>
            <div className="flex items-center gap-2">
              {ROOM_CLASS_OPTIONS.map((rc) => {
                const selected = roomClasses.includes(rc.id);
                return (
                  <button
                    key={rc.id}
                    type="button"
                    onClick={() => toggleRoomClass(rc.id)}
                    className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                      selected
                        ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {rc.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Booking Type */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wide block">
              Hình thức đặt áp dụng:
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {BOOKING_TYPE_OPTIONS.map((bt) => {
                const selected = bookingTypes.includes(bt.id);
                return (
                  <button
                    key={bt.id}
                    type="button"
                    onClick={() => toggleBookingType(bt.id)}
                    className={`py-1.5 px-2.5 rounded-lg border text-xs font-bold transition-all ${
                      selected
                        ? "bg-emerald-700 text-white border-emerald-800 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {bt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RP-3: room limit (ROOM_PRICING_ENABLED only) — none selected = every room of the selected classes */}
        {roomPricingUi && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wide block">Phòng áp dụng:</label>
              {roomIds.length > 0 ? (
                <button type="button" onClick={() => setRoomIds([])} className="text-[11px] font-bold text-slate-500 hover:text-slate-800">
                  Bỏ chọn phòng
                </button>
              ) : null}
            </div>
            {roomIds.length === 0 ? (
              <p className="text-[11px] text-slate-500">Tất cả phòng của hạng đã chọn</p>
            ) : null}
            {roomGroups.map(([propertyId, groupRooms]) => (
              <div key={propertyId} className="space-y-1">
                {propertyId ? <p className="text-[11px] font-semibold text-slate-500">{branchLabel(propertyId)}</p> : null}
                <div className="flex flex-wrap gap-1.5">
                  {groupRooms.map((r) => {
                    const selected = roomIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => toggleRoomId(r.id)}
                        aria-pressed={selected}
                        className={`py-1.5 px-2.5 rounded-lg border text-xs font-bold transition-all ${
                          selected
                            ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        {r.room_number}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Section 5B: OTA v2.0 Advanced Rules (Min Nights, Per-guest limit, Blackout dates, Holiday stacking) */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wide block">
            ⚙️ Điều Kiện Nâng Cao (OTA Rules v2.0)
          </span>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Số đêm tối thiểu (Min Nights)
              </label>
              <input
                type="number"
                min="1"
                value={minNights}
                onChange={(e) => setMinNights(e.target.value)}
                className="w-full rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Giới hạn lượt / 1 SĐT khách
              </label>
              <input
                type="number"
                min="1"
                value={maxUsesPerGuest}
                onChange={(e) => setMaxUsesPerGuest(e.target.value)}
                placeholder="Không giới hạn"
                className="w-full rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-2">
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide block">🚫 Ngày không áp dụng (cao điểm, lễ…)</span>
            <BlackoutPicker value={blackoutDates} onChange={setBlackoutDates} />
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-2">
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide block">🗓️ Loại trừ theo thứ × hình thức thuê</span>
            <ExclusionMatrix value={exclusionRules} onChange={setExclusionRules} activeDays={daysOfWeek} activeTypes={bookingTypes} />
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 pt-1">
            <input
              type="checkbox"
              checked={!isStackableWithHoliday}
              onChange={(e) => setIsStackableWithHoliday(!e.target.checked)}
              className="w-4 h-4 rounded text-emerald-600"
            />
            <span>
              Không áp dụng vào ngày Lễ
              <span className="block font-normal text-slate-500">
                Bỏ trống = ngày Lễ vẫn được giảm (phụ thu Lễ vẫn tính, ưu đãi chỉ giảm trên giá phòng). Chọn = ngày Lễ tính giá Lễ hoặc giá gốc, không giảm.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-xs text-slate-700">
            <input type="checkbox" checked={isStackable} onChange={(e) => setIsStackable(e.target.checked)} className="mt-0.5 w-4 h-4 rounded text-indigo-600" />
            <span>
              <span className="font-bold text-indigo-900">➕ Cho phép cộng dồn</span>
              <span className="block text-slate-600">
                Cộng với các ưu đãi cộng dồn khác cùng áp được cho kỳ ở (VD: −15% + giảm thêm 100.000đ). Hệ thống chọn mức lợi hơn cho khách giữa &quot;1 ưu đãi tốt nhất&quot; và &quot;tất cả ưu đãi cộng dồn&quot;; tổng giảm không vượt giá phòng. Thứ tự cộng dồn chỉnh ở danh sách ưu đãi.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded text-emerald-600"
            />
            <span>
              <span className="font-bold text-emerald-900">🤖 Công khai cho Home (AI lễ tân)</span>
              <span className="block text-slate-600">
                Home giới thiệu ưu đãi này khi khách hỏi và hệ thống tự áp (không cần mã) cho khách đủ điều kiện — chọn ưu đãi tốt nhất. Tắt = chỉ áp khi khách đưa mã.
              </span>
            </span>
          </label>
        </div>

        {/* Section 6: Limits & Status */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
              <input
                type="checkbox"
                checked={hasUsageLimit}
                onChange={(e) => setHasUsageLimit(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
              />
              <span>Giới hạn tổng lượt dùng:</span>
            </label>
            {hasUsageLimit && (
              <input
                type="number"
                min="1"
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                placeholder="VD: 100"
                className="w-24 rounded-lg bg-white border border-slate-300 px-2 py-1 text-xs font-mono font-bold text-center"
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="promo_is_active"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 rounded text-emerald-600 border-slate-300 focus:ring-emerald-500"
            />
            <label htmlFor="promo_is_active" className="text-xs font-bold text-slate-800 cursor-pointer">
              Đang kích hoạt (Cho phép áp dụng)
            </label>
          </div>
        </div>

        {/* PC-2: what this promotion does, in one sentence + warnings */}
        <div className="rounded-xl border border-slate-300 bg-white p-3 space-y-2">
          <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">Tóm tắt</p>
          <p className="text-xs text-slate-800 leading-relaxed">{summaryText}</p>
          {warnings.map((w) => (
            <p
              key={w.message}
              className={`text-[11px] rounded-lg px-2 py-1.5 ${w.level === "error" ? "bg-rose-50 text-rose-800 border border-rose-200" : w.level === "warn" ? "bg-amber-50 text-amber-900 border border-amber-200" : "bg-sky-50 text-sky-900 border border-sky-200"}`}
            >
              {w.level === "error" ? "⛔ " : w.level === "warn" ? "⚠️ " : "ℹ️ "}
              {w.message}
            </p>
          ))}
          <p className="text-[11px] text-slate-500">Muốn kiểm tra một lịch cụ thể? Dùng &quot;🧪 Thử giá&quot; ở đầu trang sau khi lưu.</p>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
          <Button type="submit" variant="primary" isLoading={submitting} leftIcon={<span>💾</span>}>
            {promotion ? "Lưu Thay Đổi" : "Tạo Ưu Đãi"}
          </Button>
        </div>
      </form>
      <ImpactConfirm request={impactReq} onClose={() => setImpactReq(null)} />
    </Modal>
  );
};
