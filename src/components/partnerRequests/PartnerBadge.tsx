"use client";

import React from "react";
import type { PartnerChip } from "@/types";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { can } from "@/lib/rbac";

/** owner 2026-12-13: the partner source of a booking is for the quản lí only. */
export function usePartnerSalesVisible(): boolean {
  return can(useAdminStaff()?.role, "partner_sales.view");
}

/** PTN-3 "Nguồn bán" chip: 🤝 {partner} (+ chặng i/N for a split stay). Renders nothing for direct bookings. */
export const PartnerBadge: React.FC<{ partner?: PartnerChip | null; size?: "xs" | "sm"; className?: string }> = ({ partner, size = "sm", className = "" }) => {
  const visible = usePartnerSalesVisible();
  if (!partner || !visible) return null;
  const seg = partner.segmentCount > 1 ? ` · chặng ${partner.segmentIndex + 1}/${partner.segmentCount}` : "";
  const label = `${partner.name ?? `Partner #${partner.partnerId}`}${seg}`;
  const sz = size === "xs" ? "text-[9px] px-1 py-px" : "text-[10px] px-1.5 py-0.5";
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 font-bold max-w-[180px] truncate ${sz} ${className}`}
      title={`Nguồn bán: partner ${label}${partner.requestRef ? ` · ${partner.requestRef}` : ""}`}
    >
      <span aria-hidden>🤝</span>
      <span className="truncate">{label}</span>
    </span>
  );
};

/** One-line text for tooltips ("Partner Đối Tác A · YC-… · chặng 1/2"). */
export function partnerLine(partner?: PartnerChip | null): string | null {
  if (!partner) return null;
  return [`Partner ${partner.name ?? `#${partner.partnerId}`}`, partner.requestRef, partner.segmentCount > 1 ? `chặng ${partner.segmentIndex + 1}/${partner.segmentCount}` : null]
    .filter(Boolean)
    .join(" · ");
}
