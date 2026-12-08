"use client";
/** JRN-1: manager-only screens; other staff see a "chỉ quản lý" notice (the BFF also answers 403). */
import React from "react";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { can } from "@/lib/rbac";
import { ManagerOnlyNotice } from "./JourneyBadges";

export const JourneysGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const staff = useAdminStaff();
  return can(staff?.role, "journeys.view") ? <>{children}</> : <ManagerOnlyNotice />;
};
