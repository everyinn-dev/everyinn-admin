import type { Metadata } from "next";
import { HousekeepingShell } from "@/components/housekeeping/HousekeepingShell";

export const metadata: Metadata = {
  title: "Every Inn — Housekeeping",
};

export default function HousekeepingLayout({ children }: { children: React.ReactNode }) {
  return <HousekeepingShell>{children}</HousekeepingShell>;
}
