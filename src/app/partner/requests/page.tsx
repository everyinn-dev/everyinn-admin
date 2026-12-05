"use client";

import React, { Suspense } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { PartnerRequestList } from "@/components/partner/PartnerRequestList";

/** PTN-3 "Yêu cầu & Đơn của tôi" (drawer at `?request=<id>`, tab at `?tab=created|closed`). */
export default function PartnerRequestsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-40 flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <PartnerRequestList />
    </Suspense>
  );
}
