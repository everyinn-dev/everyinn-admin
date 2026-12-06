"use client";
/**
 * PTN-5 page opened by the Topbar bell and the manager popup: only the partner requests (no bookings list).
 * URL-driven: `?request=<id>` opens that request's review drawer.
 */
import React, { useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { can } from "@/lib/rbac";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { PartnerRequestsTab } from "@/components/partnerRequests/PartnerRequestsTab";

export const PartnerRequestsPage: React.FC = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "/partner-requests";
  const staff = useAdminStaff();
  const canSee = can(staff?.role, "partner_requests.view");
  const requestId = searchParams?.get("request") || null;

  const openRequest = useCallback(
    (id: string | null) => router.replace(id ? `${pathname}?request=${encodeURIComponent(id)}` : pathname, { scroll: false }),
    [router, pathname],
  );

  if (staff && !canSee) {
    return (
      <div className="py-24 text-center text-sm text-slate-500 font-semibold">
        Bạn không có quyền xem yêu cầu từ partner. <Link href="/bookings" className="text-emerald-700 underline">Về danh sách đặt phòng</Link>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <h1 className="text-lg font-extrabold text-slate-800 border-b border-slate-200 pb-2">🤝 Yêu cầu từ partner</h1>
      <PartnerRequestsTab requestId={requestId} onOpenRequest={openRequest} />
    </div>
  );
};
