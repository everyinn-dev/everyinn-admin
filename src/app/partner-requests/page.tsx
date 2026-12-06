import React from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { PartnerRequestsPage } from "./PartnerRequestsPage";

export const metadata = {
  title: "Yêu cầu từ partner | Every Inn Admin",
  description: "Yêu cầu đặt phòng partner gửi — duyệt, sửa hoặc từ chối",
};

export default function PartnerRequestsRoute() {
  return (
    <AdminShell>
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
        <React.Suspense fallback={<div className="py-24 text-center text-sm text-slate-500 font-semibold">Đang tải...</div>}>
          <PartnerRequestsPage />
        </React.Suspense>
      </div>
    </AdminShell>
  );
}
