"use client";
/**
 * PTN-5 /bookings tabs: "Đơn đặt phòng" (the existing list, default) | "Yêu cầu từ partner (N)".
 * URL-driven: `?tab=partner` selects the partner tab, `&request=<id>` opens that request's review drawer.
 */
import React, { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { can } from "@/lib/rbac";
import { LEGACY_PARTNER_REQUESTS_NAV } from "@/lib/adminNav";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { PartnerRequestsTab } from "@/components/partnerRequests/PartnerRequestsTab";
import { usePartnerRequestFeed } from "@/components/partnerRequests/usePartnerRequestFeed";
import { BookingsListClient } from "./BookingsListClient";

export const BookingsTabs: React.FC = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "/bookings";
  const role = useAdminStaff()?.role;
  const canSee = LEGACY_PARTNER_REQUESTS_NAV && can(role, "partner_requests.view"); // PTN-P: legacy tab hidden
  const feed = usePartnerRequestFeed(canSee);
  const tab = canSee && searchParams?.get("tab") === "partner" ? "partner" : "bookings";
  const requestId = tab === "partner" ? searchParams?.get("request") || null : null;

  const go = useCallback(
    (next: { tab: "bookings" | "partner"; request?: string | null }) => {
      const q = new URLSearchParams();
      if (next.tab === "partner") {
        q.set("tab", "partner");
        if (next.request) q.set("request", next.request);
      }
      const qs = q.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const open = feed?.counts.open ?? null;
  const tabCls = (active: boolean) =>
    `px-4 py-2 text-sm font-bold border-b-2 -mb-px transition-colors cursor-pointer ${
      active ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
    }`;

  return (
    <div className={canSee ? "space-y-5" : undefined}>
      {canSee && (
        <div className="flex items-end gap-1 border-b border-slate-200" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "bookings"} className={tabCls(tab === "bookings")} onClick={() => tab !== "bookings" && go({ tab: "bookings" })}>
            Đơn đặt phòng
          </button>
          <button type="button" role="tab" aria-selected={tab === "partner"} className={tabCls(tab === "partner")} onClick={() => tab !== "partner" && go({ tab: "partner" })}>
            🤝 Yêu cầu từ partner
            {open !== null && (
              <span className={`ml-1.5 inline-flex min-w-5 justify-center rounded-full px-1.5 py-px text-[11px] ${open > 0 ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-500"}`}>{open}</span>
            )}
          </button>
        </div>
      )}
      {tab === "partner" ? (
        <PartnerRequestsTab requestId={requestId} onOpenRequest={(id) => go({ tab: "partner", request: id })} />
      ) : (
        <BookingsListClient />
      )}
    </div>
  );
};
