"use client";

import React, { Suspense } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { Spinner } from "@/components/ui/Spinner";
import { HousekeepingManager } from "@/components/housekeeping/finance/HousekeepingManager";

/** HK-1 owner screen: assign hourly housekeepers, extra hours, monthly pay report, hourly rate. */
export default function FinanceHousekeepingPage() {
  return (
    <AdminShell>
      <Suspense
        fallback={
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        }
      >
        <HousekeepingManager />
      </Suspense>
    </AdminShell>
  );
}
