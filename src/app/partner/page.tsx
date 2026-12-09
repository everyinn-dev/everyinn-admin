import { redirect } from "next/navigation";

/**
 * PTN-P: partners book (hold → pay) on the landing; the Admin partner portal is "Thu nhập" only. Old links to
 * /partner land there.
 */
export default function PartnerHomePage() {
  redirect("/partner/income");
}
