"use client";
/**
 * HK-1 "🧹 Quản lý Housekeeping" button on /finance. Shown to managers only, and only when the HOUSEKEEPING_ENABLED
 * flag is on: the flag is probed with the cheapest manager route (Admin D1 only, no Core call); 404
 * HOUSEKEEPING_DISABLED or any error hides the button (fail-closed).
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { can } from "@/lib/rbac";
import { hkGet } from "./hkApi";

export const HousekeepingEntryButton: React.FC = () => {
  const allowed = can(useAdminStaff()?.role, "housekeeping.manage");
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    void hkGet("/api/housekeeping/housekeepers").then((r) => {
      if (!cancelled) setEnabled(r.ok);
    });
    return () => {
      cancelled = true;
    };
  }, [allowed]);

  if (!allowed || !enabled) return null;
  return (
    <Link
      href="/finance/housekeeping"
      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-sm font-semibold text-emerald-800 shadow-2xs hover:bg-emerald-50"
    >
      🧹 Quản lý Housekeeping
    </Link>
  );
};
