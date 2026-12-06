"use client";
/**
 * PTN-5 partner requests list (the /partner-requests page and the /bookings tab): cards filtered by Đang mở / Đã tạo đơn / Đã đóng / Tất cả,
 * keyset "Xem thêm", and the review drawer (`?tab=partner&request=<id>` opens it directly).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { classLabel } from "@/lib/roomClasses";
import { can } from "@/lib/rbac";
import { BOOKING_TYPE_LABEL, STAFF_STATUS_LABEL, STATUS_TONE, type BookingRequest, type BookingRequestList } from "@/lib/partnerRequests";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { Spinner } from "@/components/ui/Spinner";
import { PartnerRequestReviewDrawer } from "./PartnerRequestReviewDrawer";
import { usePartnerRequestFeed } from "./usePartnerRequestFeed";
import { readFailure, vnShort, vnd } from "./format";

const FILTERS = [
  { value: "open", label: "Đang mở" },
  { value: "approved", label: "Đã tạo đơn" },
  { value: "closed", label: "Đã đóng" },
  { value: "all", label: "Tất cả" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

interface Props {
  requestId: string | null;
  onOpenRequest: (id: string | null) => void;
}

export const PartnerRequestsTab: React.FC<Props> = ({ requestId, onOpenRequest }) => {
  const role = useAdminStaff()?.role;
  const canCommission = can(role, "partner_commission.view");
  const feed = usePartnerRequestFeed(can(role, "partner_requests.view"));
  const [filter, setFilter] = useState<Filter>("open");
  const [items, setItems] = useState<BookingRequest[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const fetchPage = useCallback(async (status: Filter, before: string | null): Promise<BookingRequestList> => {
    const q = new URLSearchParams({ status });
    if (before) q.set("before", before);
    const res = await apiFetch(`/api/partner-requests?${q.toString()}`, { cache: "no-store" });
    if (!res.ok) throw new Error((await readFailure(res, "Không tải được danh sách yêu cầu.")).message);
    return (await res.json()) as BookingRequestList;
  }, []);

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const page = await fetchPage(filter, null);
      if (mine !== seq.current) return;
      setItems(page.requests);
      setCursor(page.nextCursor?.before ?? null);
      setError(null);
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : "Không tải được danh sách yêu cầu.");
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [fetchPage, filter]);

  // first page on filter change, and again whenever the shared open-request poll sees a change
  useEffect(() => {
    void reload();
  }, [reload, feed]);

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    const mine = seq.current;
    try {
      const page = await fetchPage(filter, cursor);
      if (mine !== seq.current) return;
      setItems((prev) => [...prev, ...page.requests.filter((r) => !prev.some((p) => p.id === r.id))]);
      setCursor(page.nextCursor?.before ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải thêm được.");
    } finally {
      setLoadingMore(false);
    }
  };

  const counts = feed?.counts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => {
              if (f.value === filter) return;
              setLoading(true);
              setFilter(f.value);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
              filter === f.value ? "bg-emerald-600 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:border-emerald-300"
            }`}
          >
            {f.label}
            {f.value === "open" && counts ? ` (${counts.open})` : ""}
          </button>
        ))}
        {counts && counts.open > 0 && (
          <span className="text-[11px] text-slate-500 ml-auto">
            {counts.pending} chờ duyệt · {counts.reviewing} đang xử lý
          </span>
        )}
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Spinner />
        </div>
      ) : error && items.length === 0 ? (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 font-semibold flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => void reload()} className="text-xs underline cursor-pointer">
            Thử lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="py-20 text-center text-sm text-slate-500 font-semibold bg-white rounded-2xl border border-slate-200">
          {filter === "open" ? "Không có yêu cầu nào đang chờ xử lý." : "Chưa có yêu cầu nào."}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((r) => (
            <RequestCard key={r.id} request={r} canCommission={canCommission} onOpen={() => onOpenRequest(r.id)} />
          ))}
        </div>
      )}

      {cursor && !loading && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            {loadingMore ? "Đang tải…" : "Xem thêm"}
          </button>
        </div>
      )}

      {requestId && <PartnerRequestReviewDrawer key={requestId} requestId={requestId} onClose={() => onOpenRequest(null)} onChanged={() => void reload()} />}
    </div>
  );
};

const RequestCard: React.FC<{ request: BookingRequest; canCommission: boolean; onOpen: () => void }> = ({ request: r, canCommission, onOpen }) => {
  const expired = r.isOpen && Date.parse(r.expiresAt) < Date.now();
  const rooms = r.segments.map((s) => s.room.name).join(" → ");
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`text-left w-full rounded-2xl border bg-white p-4 shadow-xs hover:shadow-md hover:border-emerald-300 transition-all cursor-pointer space-y-2 ${r.isOpen ? "border-amber-200" : "border-slate-200"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-mono font-bold text-indigo-700">🤝 {r.ref}</p>
          <p className="text-sm font-bold text-slate-900 truncate">{r.partner.name ?? `Partner #${r.partner.id}`}</p>
        </div>
        <span className={`shrink-0 text-[11px] font-bold px-1.5 py-0.5 rounded border ${STATUS_TONE[r.status]}`}>{STAFF_STATUS_LABEL[r.status]}</span>
      </div>
      <p className="text-xs text-slate-700">
        <b>{BOOKING_TYPE_LABEL[r.bookingType] ?? r.bookingType}</b> · {vnShort(r.checkinAt)} → {vnShort(r.checkoutAt)} · {r.numGuests} khách
      </p>
      <p className="text-xs text-slate-600 truncate">
        {r.isSplit && <span className="font-bold text-purple-700">🔀 {r.segments.length} chặng · </span>}
        {rooms || "—"}
        {!r.isSplit && r.segments[0] ? ` (${classLabel(r.segments[0].room.roomClass)})` : ""}
      </p>
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-600 truncate">👤 {r.guest.name}</span>
        <span className="font-bold text-emerald-700">
          {vnd(r.pricing.guestTotal)}
          {canCommission && <span className="ml-1.5 font-semibold text-indigo-600">· HH {vnd(r.pricing.commission)}</span>}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
        <span>Gửi {vnShort(r.createdAt)}</span>
        {r.isOpen && <span className={expired ? "font-bold text-rose-600" : "font-bold text-amber-700"}>Hạn {vnShort(r.expiresAt)}</span>}
        {r.edited && <span className="font-bold text-amber-700">✏️ Đã chỉnh</span>}
        {r.status === "approved" && r.bookingIds.length > 0 && <span className="font-mono text-emerald-700">{r.bookingIds.map((id) => `#${id}`).join(", ")}</span>}
        {r.status === "rejected" && r.decision?.rejectLabel && <span className="text-rose-600">{r.decision.rejectLabel}</span>}
      </div>
    </button>
  );
};
