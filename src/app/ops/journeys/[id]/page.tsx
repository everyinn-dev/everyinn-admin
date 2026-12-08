"use client";

import React from "react";
import { useParams } from "next/navigation";
import { AdminShell } from "@/components/layout/AdminShell";
import { JourneysGate } from "@/components/journeys/JourneysGate";
import { JourneyDetailView } from "@/components/journeys/JourneyDetailView";

/** JRN-1 manager: one booking journey (deep link from Telegram stuck alerts, the booking drawer and request drawer). */
export default function JourneyDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id ?? ""));
  return (
    <AdminShell>
      <JourneysGate>
        <JourneyDetailView key={id} id={id} />
      </JourneysGate>
    </AdminShell>
  );
}
