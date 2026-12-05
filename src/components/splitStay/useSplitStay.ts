"use client";

import { useEffect, useState } from "react";
import type { SplitStayResult } from "@/lib/splitStayView";

export interface SplitStayQuery {
  propertyId: string;
  checkinAt: string;
  checkoutAt: string;
  numGuests: number;
  earlyCheckinHours: number;
  lateCheckoutHours: number;
  roomClass?: string;
}

interface Answer {
  key: string;
  result: SplitStayResult | null;
  error: string | null;
}

/**
 * Asks the planner (`/api/availability/split-stay` for staff, `/api/partner/availability/split-stay` for partners)
 * whenever the query changes; `query: null` = off. A newer query aborts the older call; `refreshKey` re-asks.
 * Loading is derived (the answer on hand belongs to another query), so nothing is set synchronously in the effect.
 */
export function useSplitStay(endpoint: string, query: SplitStayQuery | null, refreshKey = 0) {
  const [answer, setAnswer] = useState<Answer>({ key: "", result: null, error: null });
  const body = query ? JSON.stringify(query) : "";
  const key = body ? `${endpoint}#${refreshKey}#${body}` : "";

  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctrl.signal })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as SplitStayResult & { error?: string };
        if (ctrl.signal.aborted) return;
        setAnswer(res.ok ? { key, result: data, error: null } : { key, result: null, error: data.error || "Không tìm được phương án ghép phòng." });
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name === "AbortError") return;
        setAnswer({ key, result: null, error: "Lỗi kết nối khi tìm phương án ghép phòng." });
      });
    return () => ctrl.abort();
  }, [endpoint, key, body]);

  const current = key !== "" && answer.key === key;
  return {
    result: current ? answer.result : null,
    loading: key !== "" && !current,
    error: current ? answer.error : null,
  };
}
