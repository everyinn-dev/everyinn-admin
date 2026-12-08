"use client";

import React, { Suspense } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { Spinner } from "@/components/ui/Spinner";
import { JourneysGate } from "@/components/journeys/JourneysGate";
import { JourneySearch } from "@/components/journeys/JourneySearch";

/** JRN-1 manager: "Tra cứu hành trình đặt phòng". */
export default function JourneysPage() {
  return (
    <AdminShell>
      <JourneysGate>
        <Suspense
          fallback={
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          }
        >
          <JourneySearch />
        </Suspense>
      </JourneysGate>
    </AdminShell>
  );
}
