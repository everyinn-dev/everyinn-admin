"use client";

import React, { useState } from "react";
import { Promotion, PromotionCampaign, PromotionCategory, PromotionBadgeColor } from "@/types/promotions";
import { promotionStatus, STATUS_LABEL, todayVn, type PromotionStatus } from "@/lib/promotionStatus";
import { exclusionSummary, fmtDate } from "./PromotionExclusions";
import { ImpactConfirm, type ImpactRequest } from "./ImpactConfirm";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { useRooms, roomNumberMap } from "@/lib/useRooms";

interface PromotionsListProps {
  promotions: Promotion[];
  categories: PromotionCategory[];
  /** PC-1: Admin campaigns (not archived) */
  campaigns?: PromotionCampaign[];
  /** PC-3: live public promotions on no public campaign card (guests get them, the landing does not advertise them) */
  unlistedPublicPromotions?: { id: string; name: string }[];
  loading: boolean;
  onRefresh: () => void;
  onEdit: (promotion: Promotion) => void;
  /** campaignId = "+ Ưu đãi" inside a campaign */
  onCreateNew: (campaignId?: string | null) => void;
  onCreateCampaign?: () => void;
  onEditCampaign?: (campaign: PromotionCampaign) => void;
  /** PC-2: open the form prefilled with a copy */
  onDuplicate?: (promotion: Promotion) => void;
}

const plusDaysYmd = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const endOfMonthYmd = (ymd: string) => {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
};

const STATUS_PILL: Record<PromotionStatus, string> = {
  live: "bg-emerald-100 text-emerald-800 border-emerald-300",
  paused: "bg-slate-100 text-slate-600 border-slate-300",
  campaign_paused: "bg-slate-100 text-slate-600 border-slate-300",
  expired: "bg-rose-100 text-rose-800 border-rose-300",
  upcoming: "bg-sky-100 text-sky-800 border-sky-300",
};
const dmy = (d: string | null | undefined) => (d ? fmtDate(d) : "…");

const BADGE_COLOR_STYLES: Record<PromotionBadgeColor, { bg: string; text: string; border: string }> = {
  purple: { bg: "bg-purple-50", text: "text-purple-800", border: "border-purple-200" },
  amber: { bg: "bg-amber-50", text: "text-amber-800", border: "border-amber-200" },
  emerald: { bg: "bg-emerald-50", text: "text-emerald-800", border: "border-emerald-200" },
  sky: { bg: "bg-sky-50", text: "text-sky-800", border: "border-sky-200" },
  rose: { bg: "bg-rose-50", text: "text-rose-800", border: "border-rose-200" },
  indigo: { bg: "bg-indigo-50", text: "text-indigo-800", border: "border-indigo-200" },
};

export const PromotionsList: React.FC<PromotionsListProps> = ({
  promotions,
  categories,
  campaigns = [],
  unlistedPublicPromotions = [],
  loading,
  onRefresh,
  onEdit,
  onCreateNew,
  onCreateCampaign,
  onEditCampaign,
  onDuplicate,
}) => {
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState<"all" | "active" | "expired" | "inactive">("all");
  const [selectedCampaign, setSelectedCampaign] = useState<string>("all");
  const [campaignBusy, setCampaignBusy] = useState<string | null>(null);
  const [impactReq, setImpactReq] = useState<ImpactRequest | null>(null);
  const [extendFor, setExtendFor] = useState<string | null>(null);
  const [extendDate, setExtendDate] = useState("");
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  const statusOf = (p: Promotion) => promotionStatus(p, todayStr, p.campaign_id ? campaignById.get(p.campaign_id) : null);
  // stack position among the stackable promotions (1-based)
  const stackRank = new Map(
    promotions
      .filter((p) => p.is_stackable === 1)
      .sort((a, b) => (a.stack_priority ?? 100) - (b.stack_priority ?? 100) || a.name.localeCompare(b.name))
      .map((p, i) => [p.id, i + 1]),
  );
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const todayStr = todayVn(); // #8: VN business date (was UTC)
  // RP-3: room numbers for room-limited promotions (rooms load only when one exists)
  const hasRoomLimits = promotions.some((p) => (p.applicable_room_ids?.length ?? 0) > 0);
  const roomNumbers = roomNumberMap(useRooms(hasRoomLimits));

  // Filter promotions
  const filteredPromotions = promotions.filter((p) => {
    // Search
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchName = p.name.toLowerCase().includes(term);
      const matchCode = p.code ? p.code.toLowerCase().includes(term) : false;
      const matchDesc = p.description ? p.description.toLowerCase().includes(term) : false;
      if (!matchName && !matchCode && !matchDesc) return false;
    }

    // Category
    if (selectedCategory !== "all" && p.category_id !== selectedCategory) {
      return false;
    }

    // Campaign
    if (selectedCampaign === "none" && p.campaign_id) return false;
    if (selectedCampaign !== "all" && selectedCampaign !== "none" && p.campaign_id !== selectedCampaign) return false;

    // Status (campaign included)
    const st = statusOf(p);
    if (selectedStatus === "active") {
      if (st !== "live" && st !== "upcoming") return false;
    } else if (selectedStatus === "expired") {
      if (st !== "expired") return false;
    } else if (selectedStatus === "inactive") {
      if (st !== "paused" && st !== "campaign_paused") return false;
    }

    return true;
  });

  // PC-2: every switch goes through "Ảnh hưởng của thay đổi"
  const handleToggleActive = (p: Promotion) =>
    setImpactReq({
      kind: "promotion",
      id: p.id,
      title: p.is_active ? `Tắt ưu đãi "${p.name}"` : `Bật ưu đãi "${p.name}"`,
      summary: p.is_active
        ? "Ưu đãi ngừng áp dụng cho báo giá, giữ phòng và booking mới ngay khi lưu."
        : `Ưu đãi áp dụng lại${p.end_date && p.end_date < todayStr ? " — nhưng đã quá ngày kết thúc, hãy gia hạn" : ""}.`,
      confirmLabel: p.is_active ? "Tắt ưu đãi" : "Bật ưu đãi",
      danger: !!p.is_active,
      onConfirm: () => doToggleActive(p),
    });

  const doToggleActive = async (p: Promotion) => {
    try {
      setTogglingId(p.id);
      const newStatus = p.is_active ? 0 : 1;
      const res = await fetch(`/api/promotions/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: newStatus }),
      });

      if (!res.ok) {
        throw new Error("Không thể thay đổi trạng thái.");
      }

      toast.success(
        newStatus
          ? `Đã bật "${p.name}".${p.is_public ? " Khách trên web và AI thấy trong ≤ 1 phút." : ""}`
          : `Đã tắt "${p.name}". Booking đã tạo không đổi; giữ phòng đang mở sẽ được báo giá mới khi xác nhận.`,
        "Cập nhật thành công"
      );
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || "Lỗi cập nhật trạng thái.", "Lỗi");
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = (p: Promotion) =>
    setImpactReq({
      kind: "promotion",
      id: p.id,
      title: `Lưu trữ ưu đãi "${p.name}"`,
      summary: "Ưu đãi biến mất khỏi danh sách và ngừng áp dụng. Lịch sử booking đã dùng vẫn giữ nguyên.",
      confirmLabel: "Lưu trữ",
      danger: true,
      onConfirm: () => doDelete(p),
    });

  const doDelete = async (p: Promotion) => {
    try {
      setDeletingId(p.id);
      const res = await fetch(`/api/promotions/${p.id}`, {
        method: "DELETE",
      });

      const data = (await res.json()) as any;
      if (!res.ok) {
        throw new Error(data.error || "Không thể xóa ưu đãi.");
      }

      toast.success(`Đã lưu trữ "${p.name}". Web và AI lễ tân cập nhật trong ≤ 1 phút.`, "Đã lưu trữ");
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || "Lỗi xóa ưu đãi.", "Lỗi");
    } finally {
      setDeletingId(null);
    }
  };

  const toggleCampaign = (c: PromotionCampaign) =>
    setImpactReq({
      kind: "group",
      id: c.id,
      title: c.isActive ? `Tắt chiến dịch "${c.name}"` : `Bật chiến dịch "${c.name}"`,
      summary: c.isActive ? "Mọi ưu đãi trong chiến dịch ngừng áp dụng và thẻ ưu đãi rời landing (từng ưu đãi giữ nguyên cài đặt riêng)." : "Các ưu đãi đang bật trong chiến dịch áp dụng lại.",
      confirmLabel: c.isActive ? "Tắt chiến dịch" : "Bật chiến dịch",
      danger: c.isActive,
      onConfirm: () => doToggleCampaign(c),
    });

  const doToggleCampaign = async (c: PromotionCampaign) => {
    try {
      setCampaignBusy(c.id);
      const res = await fetch(`/api/promotions/campaigns/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: c.version, isActive: !c.isActive }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Không đổi được trạng thái chiến dịch.");
      toast.success(c.isActive ? `Đã tắt chiến dịch "${c.name}" — các ưu đãi bên trong ngừng áp dụng.` : `Đã bật chiến dịch "${c.name}".`, "Cập nhật thành công");
      onRefresh();
    } catch (err: any) {
      toast.error(err.message, "Lỗi");
    } finally {
      setCampaignBusy(null);
    }
  };

  const archiveCampaign = (c: PromotionCampaign) =>
    setImpactReq({
      kind: "group",
      id: c.id,
      title: `Lưu trữ chiến dịch "${c.name}"`,
      summary: `${c.promoCount} ưu đãi trong chiến dịch sẽ ngừng áp dụng (vẫn giữ lịch sử).`,
      confirmLabel: "Lưu trữ chiến dịch",
      danger: true,
      onConfirm: () => doArchiveCampaign(c),
    });

  const doArchiveCampaign = async (c: PromotionCampaign) => {
    try {
      setCampaignBusy(c.id);
      const res = await fetch(`/api/promotions/campaigns/${c.id}/archive`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: c.version }) });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Không lưu trữ được chiến dịch.");
      toast.success(`Đã lưu trữ chiến dịch "${c.name}".`, "Đã lưu trữ");
      onRefresh();
    } catch (err: any) {
      toast.error(err.message, "Lỗi");
    } finally {
      setCampaignBusy(null);
    }
  };

  // PC-2: "Gia hạn" — new end date through the impact dialog
  const askExtend = (p: Promotion, to: string) => {
    setExtendFor(null);
    setImpactReq({
      kind: "promotion",
      id: p.id,
      title: p.end_date ? `Gia hạn "${p.name}"` : `Đặt ngày kết thúc cho "${p.name}"`,
      summary: p.end_date
        ? `Ngày kết thúc: ${dmy(p.end_date)} → ${dmy(to)}.`
        : `Ưu đãi đang không giới hạn ngày — sau khi lưu sẽ kết thúc vào ${dmy(to)}.`,
      confirmLabel: p.end_date ? "Gia hạn" : "Đặt ngày kết thúc",
      onConfirm: async () => {
        const res = await fetch(`/api/promotions/${p.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ end_date: to, ...(p.start_date && p.start_date > to ? { start_date: to } : {}), expectedVersion: p.version }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          toast.error(res.status === 409 ? "Ưu đãi vừa được người khác sửa — đã tải lại, hãy thử lại." : data.error || "Không gia hạn được.", "Lỗi");
          onRefresh();
          return;
        }
        toast.success(`Đã gia hạn "${p.name}" đến hết ${dmy(to)}.${p.is_public ? " Khách thấy trên web và AI trong ≤ 1 phút." : ""}`, "Đã gia hạn");
        onRefresh();
      },
    });
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    toast.success(`Đã copy mã: ${code}`, "Copy thành công");
  };

  const renderCard = (p: Promotion) => {
            const st = statusOf(p);
            const isExpired = st === "expired";
            const isSeasonal = !!(p.start_date || p.end_date);
            const badgeStyle =
              BADGE_COLOR_STYLES[(p.category_color as PromotionBadgeColor) || "purple"] || BADGE_COLOR_STYLES.purple;

            return (
              <div
                key={p.id}
                className={`rounded-2xl bg-white border transition-all shadow-xs flex flex-col justify-between overflow-hidden ${
                  st === "paused" || st === "campaign_paused"
                    ? "opacity-65 border-slate-200 bg-slate-50/50"
                    : isExpired
                    ? "border-rose-200 bg-rose-50/20"
                    : "border-slate-200/90 hover:border-slate-300 hover:shadow-sm"
                }`}
              >
                {/* Header */}
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    {/* Category Badge */}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badgeStyle.bg} ${badgeStyle.text} ${badgeStyle.border}`}
                    >
                      <span>{p.category_icon || "🎁"}</span>
                      <span>{p.category_name || "Ưu đãi"}</span>
                    </span>

                    {/* Status Pill */}
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${STATUS_PILL[st]}`}>{STATUS_LABEL[st]}</span>
                  </div>

                  {/* Title & Voucher Code */}
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 leading-snug line-clamp-2">
                      {p.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.is_public === 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800" title="Home (AI lễ tân) giới thiệu và tự áp ưu đãi này">
                          🤖 Công khai cho Home
                        </span>
                      )}
                      {p.is_stackable === 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800" title="Cộng dồn với ưu đãi cộng dồn khác; số = thứ tự cộng">
                          ➕ Cộng dồn #{stackRank.get(p.id) ?? "?"}
                        </span>
                      )}
                    </div>
                    {p.code && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span className="font-mono text-xs font-extrabold bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200 tracking-wider">
                          {p.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyCode(p.code!)}
                          title="Copy mã voucher"
                          className="text-slate-400 hover:text-slate-700 text-xs transition-colors p-1"
                        >
                          📋
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Description */}
                  {p.description && (
                    <p className="text-xs text-slate-600 line-clamp-2">{p.description}</p>
                  )}

                  {/* Discount Value Highlight */}
                  <div className="p-3 rounded-xl bg-gradient-to-r from-emerald-50 via-teal-50 to-white border border-emerald-200/80 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block">
                        Mức Chiết Khấu
                      </span>
                      <span className="text-base font-extrabold text-emerald-800 font-mono">
                        {p.discount_type === "percentage"
                          ? `Giảm ${p.discount_value}%`
                          : `Giảm ${p.discount_value.toLocaleString("vi-VN")} đ`}
                      </span>
                    </div>

                    {p.max_discount_amount && p.discount_type === "percentage" && (
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 font-medium block">Tối đa</span>
                        <span className="text-xs font-mono font-bold text-slate-800">
                          {p.max_discount_amount.toLocaleString("vi-VN")} đ
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Conditions & Criteria */}
                  <div className="space-y-1.5 text-[11px] text-slate-600 pt-1">
                    {/* Tiers */}
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="font-bold text-slate-500">Đối tượng:</span>
                      {p.applicable_loyalty_tiers.length === 0 || p.applicable_loyalty_tiers.length === 4 ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                          Mọi khách hàng
                        </span>
                      ) : (
                        p.applicable_loyalty_tiers.map((t) => (
                          <span
                            key={t}
                            className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 font-bold uppercase text-[10px]"
                          >
                            {t}
                          </span>
                        ))
                      )}
                    </div>

                    {/* Rooms & Types */}
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="font-bold text-slate-500">Phòng:</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                        {p.applicable_room_classes.length > 0 ? p.applicable_room_classes.join(", ") : "Mọi hạng phòng"}
                      </span>
                      {p.applicable_room_ids && p.applicable_room_ids.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[10px]">
                          Phòng: {p.applicable_room_ids.map((id) => roomNumbers[id] ?? id).join(", ")}
                        </span>
                      )}
                      {p.min_order_amount > 0 && (
                        <span className="text-slate-400">
                          • Đơn từ {p.min_order_amount.toLocaleString("vi-VN")}đ
                        </span>
                      )}
                    </div>

                    {/* PC-1: exclusions */}
                    {((p.exclusion_rules?.length ?? 0) > 0 || (p.blackout_dates?.length ?? 0) > 0) && (
                      <div className="text-[11px] text-rose-700">
                        <span className="font-bold">Không áp dụng:</span>{" "}
                        {[exclusionSummary(p.exclusion_rules), (p.blackout_dates?.length ?? 0) > 0 ? `${p.blackout_dates!.length} ngày cao điểm` : ""].filter(Boolean).join(" · ")}
                      </div>
                    )}

                    {/* Validity Period */}
                    <div className="flex items-center gap-1.5 pt-1 text-slate-600 font-medium">
                      <span>🗓️</span>
                      {isSeasonal ? (
                        <span>
                          {p.start_date ? dmy(p.start_date) : "Ngay"} ➔ {p.end_date ? dmy(p.end_date) : "Vô thời hạn"}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-semibold">Áp dụng quanh năm</span>
                      )}
                    </div>

                    {/* Usage Count */}
                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100 text-slate-500 font-mono">
                      <span>Đã dùng: {p.used_count} lượt</span>
                      {p.usage_limit && <span>Giới hạn: {p.usage_limit}</span>}
                    </div>
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="p-3 bg-slate-50 border-t border-slate-200/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(p)}
                    disabled={togglingId === p.id}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                      p.is_active
                        ? "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                        : "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700"
                    }`}
                  >
                    {p.is_active ? "Tạm Dừng" : "Kích Hoạt"}
                  </button>

                  <div className="flex items-center gap-1.5 relative">
                    <button
                      type="button"
                      onClick={() => {
                        setExtendFor(extendFor === p.id ? null : p.id);
                        setExtendDate(p.end_date && p.end_date > todayStr ? plusDaysYmd(p.end_date, 7) : plusDaysYmd(todayStr, 7));
                      }}
                      className="px-2 py-1.5 rounded-lg text-xs font-bold text-amber-800 hover:bg-amber-50"
                      title="Gia hạn ngày kết thúc"
                    >
                      ⏩ Gia hạn
                    </button>
                    {extendFor === p.id && (
                      <div className="absolute bottom-full right-0 mb-2 z-20 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-lg space-y-2">
                        <p className="text-[11px] font-bold text-slate-700">Gia hạn đến</p>
                        <div className="flex flex-wrap gap-1">
                          {[
                            ["+7 ngày", plusDaysYmd(p.end_date && p.end_date > todayStr ? p.end_date : todayStr, 7)],
                            ["Hết tháng", endOfMonthYmd(p.end_date && p.end_date > todayStr ? p.end_date : todayStr)],
                            ["Hết năm", `${todayStr.slice(0, 4)}-12-31`],
                          ].map(([label, to]) => (
                            <button key={label} type="button" onClick={() => askExtend(p, to!)} className="px-2 py-1 rounded-md border border-slate-300 text-[11px] font-bold text-slate-700">
                              {label}
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-1.5">
                          <input type="date" value={extendDate} min={todayStr} onChange={(e) => setExtendDate(e.target.value)} className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-xs" />
                          <button type="button" disabled={!extendDate} onClick={() => askExtend(p, extendDate)} className="px-2 rounded-md bg-slate-900 text-white text-xs font-bold disabled:opacity-40">
                            OK
                          </button>
                        </div>
                      </div>
                    )}
                    {onDuplicate && (
                      <button type="button" onClick={() => onDuplicate(p)} className="px-2 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100" title="Tạo ưu đãi mới từ ưu đãi này">
                        ⧉ Nhân bản
                      </button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onEdit(p)}
                      className="text-xs font-bold text-slate-700"
                    >
                      ✏️ Sửa
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      disabled={deletingId === p.id}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 text-xs transition-colors"
                      title="Xóa ưu đãi"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            );
  };

  // PC-1: grouped by campaign (each campaign header + its promotions), then the promotions outside any campaign
  const groups: { campaign: PromotionCampaign | null; items: Promotion[] }[] = [
    ...campaigns
      .filter((c) => selectedCampaign === "all" || selectedCampaign === c.id)
      .map((c) => ({ campaign: c, items: filteredPromotions.filter((p) => p.campaign_id === c.id) })),
    ...(selectedCampaign === "all" || selectedCampaign === "none"
      ? [{ campaign: null, items: filteredPromotions.filter((p) => !p.campaign_id || !campaignById.has(p.campaign_id)) }]
      : []),
  ].filter((g) => g.campaign !== null || g.items.length > 0);

  return (
    <div className="space-y-4">
      {/* Filter and Search Bar */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            🔍
          </span>
          <input
            type="text"
            placeholder="Tìm theo tên ưu đãi, mã voucher..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white shadow-2xs"
          />
        </div>

        {/* Dropdowns */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs focus:outline-none focus:border-emerald-600"
          >
            <option value="all">Tất cả loại ưu đãi</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>

          {/* PC-1: campaign filter */}
          <select
            value={selectedCampaign}
            onChange={(e) => setSelectedCampaign(e.target.value)}
            className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs focus:outline-none focus:border-emerald-600"
          >
            <option value="all">Tất cả chiến dịch</option>
            <option value="none">Không thuộc chiến dịch</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value as any)}
            className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs focus:outline-none focus:border-emerald-600"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang áp dụng</option>
            <option value="expired">Đã hết hạn</option>
            <option value="inactive">Đang tạm dừng</option>
          </select>

          {/* Add Promotion Button */}
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => onCreateNew(null)}
            leftIcon={<span>✨</span>}
            className="shrink-0"
          >
            Tạo Ưu Đãi
          </Button>
          {onCreateCampaign && (
            <Button type="button" variant="secondary" size="sm" onClick={onCreateCampaign} leftIcon={<span>📦</span>} className="shrink-0">
              Tạo Chiến dịch
            </Button>
          )}
        </div>
      </div>

      {/* Promotions Cards Grid */}
      {loading ? (
        <div className="p-12 text-center text-xs text-slate-500 font-medium">
          Đang tải danh sách ưu đãi...
        </div>
      ) : filteredPromotions.length === 0 && campaigns.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center shadow-xs space-y-3">
          <div className="text-4xl">🏷️</div>
          <p className="text-sm font-bold text-slate-800">Không tìm thấy chương trình ưu đãi nào</p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Thử thay đổi bộ lọc tìm kiếm hoặc bấm nút &quot;Tạo Ưu Đãi&quot; để thiết lập chương trình khuyến mãi mới.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {unlistedPublicPromotions.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[12px] text-amber-900">
              <b>{unlistedPublicPromotions.length} ưu đãi công khai chưa có trên thẻ ưu đãi của landing:</b> {unlistedPublicPromotions.map((p) => `“${p.name}”`).join(", ")}. Khách vẫn được giảm khi đặt phòng nhưng không thấy quảng bá — thêm vào một chiến dịch đang “Hiện trên landing” nếu muốn khách thấy.
            </div>
          )}
          {groups.map(({ campaign: c, items }) => (
            <section key={c?.id ?? "none"} className="space-y-3">
              {c ? (
                <div className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${c.isActive ? "bg-amber-50/70 border-amber-200" : "bg-slate-50 border-slate-200"}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base">📦</span>
                      <h3 className="text-sm font-extrabold text-slate-900">{c.name}</h3>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${c.isActive ? "bg-emerald-100 text-emerald-800 border-emerald-300" : "bg-slate-100 text-slate-600 border-slate-300"}`}>
                        {c.isActive ? "Chiến dịch đang bật" : "Chiến dịch đang tắt"}
                      </span>
                      {/* PC-3: a public campaign is the guest promotion card */}
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${c.isPublic ? "bg-sky-100 text-sky-800 border-sky-300" : "bg-white text-slate-500 border-slate-300"}`}>
                        {c.isPublic ? "🌐 Hiện trên landing" : "Nội bộ"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {c.activePromoCount}/{c.promoCount} ưu đãi đang bật
                      {c.description ? ` · ${c.description}` : ""}
                    </p>
                    {c.isPublic && (c.display?.lines.length ?? 0) > 0 && (
                      <p className="text-[11px] text-slate-700 mt-0.5 truncate" title={c.display!.lines.join(" · ")}>
                        {c.contentLines.length ? "" : "(gợi ý) "}
                        {c.display!.lines.join(" · ")}
                      </p>
                    )}
                    {(c.warnings?.length ?? 0) > 0 && (
                      <button type="button" onClick={() => onEditCampaign?.(c)} className="mt-1 text-[11px] font-bold text-amber-800 underline decoration-dotted">
                        ⚠️ {c.warnings!.length} cảnh báo nội dung — xem
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button type="button" onClick={() => toggleCampaign(c)} disabled={campaignBusy === c.id} className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${c.isActive ? "bg-white text-slate-700 border-slate-300" : "bg-emerald-600 text-white border-emerald-700"}`}>
                      {c.isActive ? "Tắt" : "Bật"}
                    </button>
                    <button type="button" onClick={() => onCreateNew(c.id)} className="px-3 py-1.5 rounded-lg text-xs font-bold border bg-white text-emerald-800 border-emerald-300">
                      + Ưu đãi
                    </button>
                    {onEditCampaign && (
                      <button type="button" onClick={() => onEditCampaign(c)} className="px-3 py-1.5 rounded-lg text-xs font-bold border bg-white text-slate-700 border-slate-300">
                        ✏️ Sửa
                      </button>
                    )}
                    <button type="button" onClick={() => archiveCampaign(c)} disabled={campaignBusy === c.id} title="Lưu trữ chiến dịch" className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 text-xs">
                      🗄️
                    </button>
                  </div>
                </div>
              ) : campaigns.length > 0 ? (
                <h3 className="text-xs font-extrabold text-slate-500 uppercase tracking-wide">Ưu đãi không thuộc chiến dịch</h3>
              ) : null}
              {items.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{items.map(renderCard)}</div>
              ) : (
                <p className="text-[11px] text-slate-500 px-1">Chưa có ưu đãi nào trong chiến dịch này{filteredPromotions.length !== promotions.length ? " (theo bộ lọc)" : ""}.</p>
              )}
            </section>
          ))}
        </div>
      )}
      <ImpactConfirm request={impactReq} onClose={() => setImpactReq(null)} />
    </div>
  );
};
