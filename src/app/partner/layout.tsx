import type { Metadata } from "next";
import { PartnerShell } from "@/components/partner/PartnerShell";

export const metadata: Metadata = {
  title: "Every Inn — Cổng đối tác",
};

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return <PartnerShell>{children}</PartnerShell>;
}
