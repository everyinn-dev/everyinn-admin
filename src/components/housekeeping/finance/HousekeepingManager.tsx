"use client";
/**
 * HK-1 owner screen "Quản lý Housekeeping" (/finance/housekeeping, managers only, behind HOUSEKEEPING_ENABLED):
 * Phân công · Giờ phát sinh · Báo cáo tháng · Đơn giá. Tab in `?tab=`. Booking Core computes every number.
 */
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { Spinner } from "@/components/ui/Spinner";
import { can } from "@/lib/rbac";
import type { HousekeeperAccount } from "@/lib/housekeeping";
import { HK_TABS, HK_TAB_LABEL, isHousekeepingDisabled, tabOf, type HkTab } from "@/lib/housekeepingAdmin";
import { hkGet } from "./hkApi";
import { HousekeepingAssignTab } from "./HousekeepingAssignTab";
import { HousekeepingExtrasTab } from "./HousekeepingExtrasTab";
import { HousekeepingReportTab } from "./HousekeepingReportTab";
import { HousekeepingRatesTab } from "./HousekeepingRatesTab";

const TAB_ICON: Record<HkTab, string> = { assign: "🧹", extras: "⏱️", report: "📊", rates: "💵" };

export const HousekeepingManager: React.FC = () => {
  const role = useAdminStaff()?.role;
  const allowed = can(role, "housekeeping.manage");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = tabOf(params.get("tab"));

  const [housekeepers, setHousekeepers] = useState<HousekeeperAccount[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "disabled" | "error">("loading");
  const [error, setError] = useState("");

  const loadHousekeepers = useCallback(async () => {
    const r = await hkGet<{ housekeepers: HousekeeperAccount[] }>("/api/housekeeping/housekeepers", "Không tải được danh sách người dọn.");
    if (isHousekeepingDisabled(r.status, r.body)) {
      setState("disabled");
      return;
    }
    if (!r.ok || !r.body) {
      setError(r.status === 403 ? "Chỉ quản lý được dùng màn hình này." : r.message);
      setState("error");
      return;
    }
    setHousekeepers(r.body.housekeepers);
    setState("ready");
  }, []);

  useEffect(() => {
    if (allowed) void loadHousekeepers();
  }, [allowed, loadHousekeepers]);

  const go = (next: HkTab) => router.replace(`${pathname}?tab=${next}`, { scroll: false });

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/finance" className="text-xs font-semibold text-emerald-700 hover:underline">
            ← Báo cáo tài chính
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">🧹 Quản lý Housekeeping</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Người dọn theo giờ: <b>1 lần dọn = 1 đơn = 1 giờ</b> ngay sau giờ trả phòng; tính tiền khi đơn đã xác nhận và đã qua giờ trả phòng. Đơn huỷ / không
            đến không tính (thêm giờ phát sinh nếu phòng vẫn được dọn). Thu nhập = tổng giờ × đơn giá của ngày làm.
          </p>
        </div>
      </div>

      {!allowed && <Notice tone="rose">Chỉ quản lý được dùng màn hình này.</Notice>}
      {allowed && state === "loading" && (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      )}
      {allowed && state === "disabled" && (
        <Notice tone="amber">
          Chức năng Housekeeping chưa được bật trên môi trường này. Khi chủ nhà mở chức năng, màn hình phân công, giờ phát sinh, báo cáo và đơn giá sẽ hiện ở đây.
        </Notice>
      )}
      {allowed && state === "error" && <Notice tone="rose">{error}</Notice>}

      {allowed && state === "ready" && housekeepers && (
        <>
          <div role="tablist" aria-label="Quản lý Housekeeping" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
            {HK_TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => go(t)}
                className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                  tab === t ? "bg-emerald-600 text-white shadow-2xs" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {TAB_ICON[t]} {HK_TAB_LABEL[t]}
              </button>
            ))}
          </div>
          <div role="tabpanel">
            {tab === "assign" && <HousekeepingAssignTab housekeepers={housekeepers} />}
            {tab === "extras" && <HousekeepingExtrasTab housekeepers={housekeepers} />}
            {tab === "report" && <HousekeepingReportTab housekeepers={housekeepers} />}
            {tab === "rates" && <HousekeepingRatesTab />}
          </div>
        </>
      )}
    </div>
  );
};

const Notice: React.FC<{ tone: "amber" | "rose"; children: React.ReactNode }> = ({ tone, children }) => (
  <div className={`rounded-xl border px-4 py-3 text-sm ${tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>{children}</div>
);
