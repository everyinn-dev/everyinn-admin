import { redirect } from "next/navigation";

/**
 * PTN-P: the PTN-L "Yêu cầu & Đơn của tôi" page is retired (partners no longer send requests without payment).
 * Old links / bookmarks go to "Thu nhập". The list components stay in src/components/partner (legacy, unused).
 */
export default function PartnerRequestsPage() {
  redirect("/partner/income");
}
