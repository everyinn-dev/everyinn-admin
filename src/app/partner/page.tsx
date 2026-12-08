import { redirect } from "next/navigation";

/**
 * PTN-L: partners now search and book on the landing (`${LANDING_BASE_URL}/doi-tac`). The portal home is
 * "Yêu cầu & Đơn của tôi"; old links to /partner (and "Gửi lại" prefills) land there.
 */
export default function PartnerHomePage() {
  redirect("/partner/requests");
}
