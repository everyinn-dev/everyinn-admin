import type { Promotion } from "@/types/promotions";

/** Business date in Vietnam (UTC+7), YYYY-MM-DD. */
export const todayVn = (now = Date.now()): string => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);

export type PromotionStatus = "live" | "paused" | "campaign_paused" | "expired" | "upcoming";

/** PC-1 / #8: what a promotion is doing today (VN), its campaign included. */
export function promotionStatus(
  p: Pick<Promotion, "is_active" | "start_date" | "end_date" | "campaign_active">,
  today: string,
  campaign?: { startDate: string | null; endDate: string | null } | null,
): PromotionStatus {
  if (p.is_active !== 1) return "paused";
  if (p.campaign_active === false) return "campaign_paused";
  // a campaign narrows the promotion's own dates
  const end = [p.end_date, campaign?.endDate].filter((d): d is string => !!d).sort()[0] ?? null;
  const start = [p.start_date, campaign?.startDate].filter((d): d is string => !!d).sort().reverse()[0] ?? null;
  if (end && end < today) return "expired";
  if (start && start > today) return "upcoming";
  return "live";
}

export const isPromotionLive = (p: Parameters<typeof promotionStatus>[0], today: string, campaign?: Parameters<typeof promotionStatus>[2]) =>
  promotionStatus(p, today, campaign) === "live";

export const STATUS_LABEL: Record<PromotionStatus, string> = {
  live: "Đang Chạy",
  paused: "Tạm Dừng",
  campaign_paused: "Chiến dịch tắt",
  expired: "Hết Hạn",
  upcoming: "Sắp Chạy",
};
