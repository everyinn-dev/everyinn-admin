"use client";

import React, { Suspense } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { PartnerSearchView } from "@/components/partner/PartnerSearchView";

/** PTN-2 partner portal home: "Kiểm tra phòng trống" (prefilled by "Gửi lại" through the query string). */
export default function PartnerHomePage() {
  return (
    <Suspense
      fallback={
        <div className="h-40 flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <PartnerSearchView />
    </Suspense>
  );
}
