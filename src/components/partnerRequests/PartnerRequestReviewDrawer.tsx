"use client";
/**
 * PTN-5 staff review of one partner booking request ("Yêu cầu đặt phòng").
 *
 *  - Manager opens a pending request → POST /review (partner sees "Chủ nhà đang xử lý"); a 409 there is ignored.
 *  - Manager edits guest / note / guests, rooms per segment, times (one room) or a new split plan → PATCH.
 *  - "Tạo đơn" → POST /approve (409 AVAILABILITY_CHANGED highlights the segments); "Từ chối" → POST /reject.
 *  - Receptionist: read-only, no commission. Closed requests show who decided, where, when, and the bookings made.
 * Booking Core is the authority on prices, availability and the lifecycle; this screen only shows and asks.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/apiClient";
import { resolveIntentKey, type IntentKey } from "@/lib/intentKey";
import { can } from "@/lib/rbac";
import { journeyHref } from "@/lib/journeys";
import { branchLabel, classLabel } from "@/lib/roomClasses";
import {
  BOOKING_TYPE_LABEL,
  COMMISSION_STATUS_LABEL,
  COMMISSION_STATUS_TONE,
  REJECT_OPTIONS,
  STAFF_STATUS_LABEL,
  STATUS_TONE,
  editsSummary,
  formatBps,
  hasServiceFee,
  holdStateLabel,
  type BookingRequest,
  type BookingRequestEnvelope,
  type SegmentProblem,
} from "@/lib/partnerRequests";
import { useAdminStaff } from "@/components/layout/AdminShell";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import { notifyDataChanged } from "@/lib/syncEvents";
import { DECISION_VIA_LABEL, bookingLink, conflictSegments, readFailure, vnLong, vnShort, vnd } from "./format";
import { GuestEditor, RoomPicker, SplitPlanFinder, TimesEditor } from "./RequestEditors";
import { refreshPartnerRequestFeed } from "./usePartnerRequestFeed";

type Body = Record<string, unknown>;
type Editing = null | "guest" | "times" | "plans" | { room: number };
type RejectCode = (typeof REJECT_OPTIONS)[number]["code"];

interface Props {
  requestId: string;
  onClose: () => void;
  /** a write changed the request (list / counts should refresh) */
  onChanged?: () => void;
}

const card = "p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 shadow-xs";
const cardTitle = "text-xs font-bold text-slate-500 uppercase tracking-wider";

export const PartnerRequestReviewDrawer: React.FC<Props> = ({ requestId, onClose, onChanged }) => {
  const staff = useAdminStaff();
  const role = staff?.role;
  const canDecide = can(role, "partner_requests.decide");
  const canCommission = can(role, "partner_commission.view");
  const toast = useToast();
  const router = useRouter();

  const [env, setEnv] = useState<BookingRequestEnvelope | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [highlight, setHighlight] = useState<number[]>([]);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveStatus, setApproveStatus] = useState<"confirmed" | "pending">("confirmed");
  const [closingNote, setClosingNote] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectCode, setRejectCode] = useState<RejectCode | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);

  const intents = useRef<Record<string, IntentKey | null>>({});
  const reviewTried = useRef<Set<string>>(new Set());

  const load = useCallback(async (): Promise<BookingRequestEnvelope | null> => {
    try {
      const res = await apiFetch(`/api/partner-requests/${encodeURIComponent(requestId)}`, { cache: "no-store" });
      if (!res.ok) throw new Error((await readFailure(res, "Không tải được yêu cầu.")).message);
      const data = (await res.json()) as BookingRequestEnvelope;
      setEnv(data);
      setLoadError(null);
      return data;
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Không tải được yêu cầu.");
      return null;
    }
  }, [requestId]);

  // the parent passes a fresh callback each render: keep it in a ref so the load effect below runs once per request
  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    onChangedRef.current = onChanged;
  }, [onChanged]);
  const changed = useCallback(() => {
    onChangedRef.current?.();
    void refreshPartnerRequestFeed();
  }, []);

  // load, then a manager who opens a pending request takes it into "Đang xử lý"
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await load();
      const r = data?.request;
      if (cancelled || !r || !canDecide || r.status !== "pending" || reviewTried.current.has(r.id)) return;
      reviewTried.current.add(r.id);
      try {
        const res = await apiFetch(`/api/partner-requests/${encodeURIComponent(r.id)}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": `adm.pr-review.${r.id}.v${r.version}` },
          body: JSON.stringify({ expectedVersion: r.version }),
        });
        if (cancelled) return;
        if (res.ok) {
          const next = (await res.json()) as BookingRequestEnvelope;
          setEnv((prev) => ({ ...next, availability: next.availability ?? prev?.availability }));
          changed();
        } else if (res.status === 409) {
          await load(); // someone else moved it first — just show the latest
        }
      } catch {
        /* the review mark is best effort: the manager can still edit / decide */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load, canDecide, changed]);

  const r = env?.request ?? null;
  const problems = useMemo(() => {
    const m = new Map<number, SegmentProblem>();
    for (const p of env?.availability ?? []) m.set(p.segmentIndex, p);
    return m;
  }, [env?.availability]);

  /** One write: Idempotency-Key per user action (reused on retry of the same body), 409 → warn + refetch. */
  const write = useCallback(
    async (action: "patch" | "approve" | "reject", body: Body, okMessage?: string): Promise<BookingRequestEnvelope | null> => {
      if (!r) return null;
      const payload = JSON.stringify({ ...body, expectedVersion: r.version });
      const intent = resolveIntentKey(intents.current[action] ?? null, `${r.id}|${payload}`, () => `adm.pr-${action}.${crypto.randomUUID()}`);
      intents.current[action] = intent;
      const url = `/api/partner-requests/${encodeURIComponent(r.id)}${action === "patch" ? "" : `/${action}`}`;
      setBusy(action);
      try {
        const res = await apiFetch(url, {
          method: action === "patch" ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": intent.key },
          body: payload,
        });
        if (!res.ok) {
          const f = await readFailure(res, "Không thực hiện được, vui lòng thử lại.");
          if (f.status === 409) {
            intents.current[action] = null;
            if (f.code === "AVAILABILITY_CHANGED") {
              const segs = conflictSegments(f.details);
              setHighlight(segs);
              toast.warning(
                `${f.message}${segs.length && r.segments.length > 1 ? ` (chặng ${segs.map((i) => i + 1).join(", ")})` : ""} — đổi phòng rồi tạo đơn lại.`,
                "Phòng vừa có người đặt",
              );
            } else {
              toast.warning(f.message, "Yêu cầu vừa thay đổi");
            }
            await load();
            changed();
          } else {
            toast.error(f.message, "Lỗi");
          }
          return null;
        }
        const next = (await res.json()) as BookingRequestEnvelope;
        intents.current[action] = null;
        setEnv((prev) => ({ ...next, availability: next.availability ?? (next.request.isOpen ? prev?.availability : undefined) }));
        setHighlight([]);
        if (okMessage) toast.success(okMessage);
        changed();
        return next;
      } catch {
        toast.error("Mất kết nối, vui lòng thử lại (thao tác sẽ không bị lặp).", "Lỗi mạng");
        return null;
      } finally {
        setBusy(null);
      }
    },
    [r, toast, load, changed],
  );

  const save = useCallback(async (body: Body) => Boolean(await write("patch", body, "Đã lưu thay đổi — giá đã được tính lại.")), [write]);

  const changeRoom = useCallback(
    async (segmentIndex: number, roomId: string) => {
      if (!r) return false;
      if (r.isSplit) {
        const segments = r.segments.map((s) => ({ roomId: s.index === segmentIndex ? roomId : s.room.id, checkinAt: s.checkinAt, checkoutAt: s.checkoutAt }));
        return save({ propertyId: r.propertyId, segments });
      }
      return save({ roomId, bookingType: r.bookingType });
    },
    [r, save],
  );

  const approve = async () => {
    const done = await write("approve", { status: approveStatus, closingNote: closingNote.trim() || undefined });
    if (!done) return;
    setApproveOpen(false);
    notifyDataChanged("BOOKINGS_CHANGED");
    const ids = done.request.bookingIds;
    toast.success(`Đã tạo ${ids.length > 1 ? `${ids.length} đơn` : "đơn"} ${ids.map((id) => `#${id}`).join(", ")} từ yêu cầu ${done.request.ref}.`, "Tạo đơn thành công", {
      duration: 10_000,
      action: ids[0] ? { label: "Mở đơn", onClick: () => router.push(bookingLink(ids[0]!)) } : undefined,
    });
  };

  const reject = async () => {
    if (!rejectCode) return toast.warning("Vui lòng chọn lý do từ chối.");
    if (rejectCode === "other" && !rejectReason.trim()) return toast.warning("Vui lòng nhập lý do từ chối.");
    const done = await write("reject", { reasonCode: rejectCode, reason: rejectReason.trim() || undefined }, "Đã từ chối yêu cầu — partner sẽ thấy lý do.");
    if (done) setRejectOpen(false);
  };

  const editable = Boolean(r?.isOpen && canDecide);
  const edits = r ? editsSummary(r) : [];
  const expired = r ? r.isOpen && Date.parse(r.expiresAt) < Date.now() : false;
  const hold = r ? holdStateLabel(r.hold) : null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end" onClick={onClose}>
      <div className="w-full max-w-lg bg-white border-l border-slate-200 shadow-2xl h-full flex flex-col overflow-y-auto animate-in slide-in-from-right duration-200" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex items-start justify-between sticky top-0 bg-white/95 backdrop-blur-md z-10 shadow-xs">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">🤝 {r?.ref ?? requestId}</span>
              {r && <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded border ${STATUS_TONE[r.status]}`}>{STAFF_STATUS_LABEL[r.status]}</span>}
              {r?.isSplit && <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border border-purple-200 bg-purple-50 text-purple-700">🔀 Ghép {r.segments.length} chặng</span>}
              {r?.edited && <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-700">✏️ Đã chỉnh</span>}
              {r?.journeyId && can(role, "journeys.view") && (
                <a href={journeyHref(r.journeyId)} className="text-[11px] font-bold px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" title="Xem hành trình đặt phòng">
                  🧭 Hành trình
                </a>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-1 truncate">Yêu cầu từ {r ? (r.partner.name ?? `Partner #${r.partner.id}`) : "partner"}</h3>
            {r && (
              <p className="text-[11px] text-slate-500">
                Gửi lúc {vnLong(r.createdAt)}
                {r.isOpen && <span className={expired ? " text-rose-600 font-bold" : " text-amber-700 font-bold"}> · Hạn xử lý {vnShort(r.expiresAt)}{expired ? " (đã quá hạn)" : ""}</span>}
              </p>
            )}
            {hold && (
              <p
                className={`mt-1 inline-block text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                  hold.active ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-600"
                }`}
              >
                {hold.text}
              </p>
            )}
          </div>
          <button onClick={onClose} className="w-8 h-8 shrink-0 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center font-bold cursor-pointer" aria-label="Đóng">
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4 flex-1">
          {!r && !loadError && (
            <div className="py-16 flex justify-center">
              <Spinner />
            </div>
          )}
          {loadError && !r && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 font-semibold space-y-2">
              <p>{loadError}</p>
              <button type="button" onClick={() => void load()} className="text-xs underline cursor-pointer">
                Thử lại
              </button>
            </div>
          )}

          {r && (
            <>
              {/* Decision (closed) / reviewer (open) */}
              {!r.isOpen && <DecisionBox request={r} canCommission={canCommission} />}
              {r.status === "reviewing" && r.review.by && (
                <p className="text-xs text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
                  🔵 Đang xử lý bởi <b>{r.review.by.name ?? `#${r.review.by.id}`}</b>
                  {r.review.at ? ` từ ${vnShort(r.review.at)}` : ""}
                </p>
              )}
              {!canDecide && r.isOpen && <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">Chỉ quản lý được sửa, tạo đơn hoặc từ chối yêu cầu của partner.</p>}

              {/* Stay + segments */}
              <div className={card}>
                <div className="flex items-center justify-between">
                  <span className={cardTitle}>Lưu trú</span>
                  {editable && !r.isSplit && editing === null && (
                    <button type="button" onClick={() => setEditing("times")} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                      ✏️ Đổi giờ
                    </button>
                  )}
                  {editable && r.isSplit && editing === null && (
                    <button type="button" onClick={() => setEditing("plans")} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                      🔀 Tìm lại phương án
                    </button>
                  )}
                </div>
                <p className="text-sm text-slate-800">
                  <b>{BOOKING_TYPE_LABEL[r.bookingType] ?? r.bookingType}</b> · {vnShort(r.checkinAt)} → {vnShort(r.checkoutAt)} · {r.numGuests} khách
                </p>
                <p className="text-[11px] text-slate-500">Cơ sở: {branchLabel(r.propertyId)}</p>
                <div className="space-y-1.5 pt-1">
                  {r.segments.map((s) => {
                    const p = problems.get(s.index);
                    const hot = highlight.includes(s.index);
                    return (
                      <div key={s.index} className={`rounded-lg border px-3 py-2 bg-white ${hot || p ? "border-rose-300 ring-1 ring-rose-200" : "border-slate-200"}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-800">
                              {r.isSplit && <span className="text-slate-400 mr-1">{s.index + 1}.</span>}
                              {s.room.name} <span className="text-[11px] font-semibold text-slate-500">({classLabel(s.room.roomClass)})</span>
                            </p>
                            {r.isSplit && (
                              <p className="text-[11px] text-slate-500">
                                {vnShort(s.checkinAt)} → {vnShort(s.checkoutAt)}
                                {s.nights > 0 ? ` · ${s.nights} đêm` : ""}
                              </p>
                            )}
                            {r.isOpen &&
                              (p ? (
                                <p className="text-[11px] font-bold text-rose-600">⚠️ {p.message}</p>
                              ) : hot ? (
                                <p className="text-[11px] font-bold text-rose-600">⚠️ Phòng vừa có người đặt — đổi phòng khác.</p>
                              ) : env?.availability ? (
                                <p className="text-[11px] font-bold text-emerald-700">✓ Còn trống</p>
                              ) : null)}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-bold text-slate-700">{vnd(s.price.subtotal)}</p>
                            {editable && editing === null && (
                              <button type="button" onClick={() => setEditing({ room: s.index })} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                                Đổi phòng
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {editing === "times" && <TimesEditor request={r} busy={busy !== null} onSave={save} onDone={() => setEditing(null)} onError={(m) => toast.warning(m)} />}
                {editing === "plans" && (
                  <SplitPlanFinder request={r} busy={busy !== null} onUse={(segments) => save({ propertyId: r.propertyId, segments })} onDone={() => setEditing(null)} />
                )}
                {editing !== null && typeof editing === "object" && (
                  <RoomPicker request={r} segmentIndex={editing.room} busy={busy !== null} onPick={(roomId) => changeRoom(editing.room, roomId)} onDone={() => setEditing(null)} />
                )}
              </div>

              {/* Pricing */}
              <div className={card}>
                <span className={cardTitle}>Giá</span>
                <table className="w-full text-sm">
                  <tbody>
                    <tr>
                      <td className="py-0.5 text-slate-600">Giá niêm yết</td>
                      <td className="py-0.5 text-right font-semibold text-slate-800">{vnd(r.pricing.listPrice)}</td>
                    </tr>
                    {hasServiceFee(r.pricing) && (
                      <tr>
                        <td className="py-0.5 text-slate-600">Phí dịch vụ hệ thống ({formatBps(r.pricing.serviceFeeBps)})</td>
                        <td className="py-0.5 text-right font-semibold text-slate-800">{vnd(r.pricing.serviceFee)}</td>
                      </tr>
                    )}
                    <tr className="border-t border-slate-200">
                      <td className="pt-1 font-bold text-slate-900">Khách trả</td>
                      <td className="pt-1 text-right font-extrabold text-emerald-700">{vnd(r.pricing.guestTotal)}</td>
                    </tr>
                    {canCommission && (
                      <tr>
                        <td className="py-0.5 text-indigo-700">Hoa hồng partner ({formatBps(r.pricing.commissionBps)})</td>
                        <td className="py-0.5 text-right font-bold text-indigo-700">{vnd(r.pricing.commission)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Guest */}
              <div className={card}>
                <div className="flex items-center justify-between">
                  <span className={cardTitle}>Khách</span>
                  {editable && editing === null && (
                    <button type="button" onClick={() => setEditing("guest")} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                      ✏️ Sửa
                    </button>
                  )}
                </div>
                {editing === "guest" ? (
                  <GuestEditor request={r} busy={busy !== null} onSave={save} onDone={() => setEditing(null)} onError={(m) => toast.warning(m)} />
                ) : (
                  <>
                    <p className="text-base font-bold text-slate-900">{r.guest.name}</p>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {r.guest.phone && <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono font-bold">📞 {r.guest.phone}</span>}
                      {r.guest.zalo && <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 font-bold">Zalo {r.guest.zalo}</span>}
                      {r.guest.instagram && <span className="px-2 py-0.5 rounded-md bg-pink-50 border border-pink-200 text-pink-700 font-bold">📸 {r.guest.instagram}</span>}
                      {r.guest.facebook && <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 font-bold">f {r.guest.facebook}</span>}
                    </div>
                    {r.note && <p className="text-sm text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 whitespace-pre-wrap">📝 {r.note}</p>}
                  </>
                )}
              </div>

              {/* What the owner changed vs what the partner sent */}
              {edits.length > 0 && r.original && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">Chủ đã chỉnh so với bản partner gửi</span>
                    <button type="button" onClick={() => setShowOriginal((v) => !v)} className="text-[11px] font-bold text-amber-800 hover:underline cursor-pointer">
                      {showOriginal ? "Ẩn bản gốc" : "Xem bản gốc"}
                    </button>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-amber-900 space-y-0.5">
                    {edits.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                  {showOriginal && (
                    <div className="text-xs text-slate-700 bg-white border border-amber-200 rounded-lg p-2 space-y-0.5">
                      <p>
                        {BOOKING_TYPE_LABEL[r.original.bookingType] ?? r.original.bookingType} · {vnShort(r.original.checkinAt)} → {vnShort(r.original.checkoutAt)} · {r.original.numGuests} khách
                      </p>
                      {r.original.segments.map((s, i) => (
                        <p key={`${s.roomId}-${i}`}>
                          {r.original!.segments.length > 1 ? `${i + 1}. ` : "Phòng "}
                          {s.roomId} · {vnShort(s.checkinAt)} → {vnShort(s.checkoutAt)}
                        </p>
                      ))}
                      <p>
                        Khách: {r.original.guest.name}
                        {r.original.guest.phone ? ` · ${r.original.guest.phone}` : ""}
                      </p>
                      {r.original.note && <p>Ghi chú: {r.original.note}</p>}
                      <p>
                        Niêm yết {vnd(r.original.listTotal)} · Khách trả {vnd(r.original.guestTotal)}
                        {canCommission ? ` · Hoa hồng ${vnd(r.original.commission)}` : ""}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Decide */}
              {editable && editing === null && (
                <div className="space-y-2 pt-1">
                  {approveOpen ? (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 space-y-2">
                      <p className="text-sm font-bold text-emerald-900">Tạo đơn từ yêu cầu này?</p>
                      <p className="text-[11px] text-emerald-800">
                        {r.segments.length > 1 ? `${r.segments.length} đơn (mỗi chặng một đơn)` : "1 đơn"} gắn nguồn bán partner, khách trả {vnd(r.pricing.guestTotal)}.
                      </p>
                      <div className="flex gap-2">
                        {(["confirmed", "pending"] as const).map((s) => (
                          <label key={s} className={`flex-1 text-xs font-bold rounded-lg border px-2 py-1.5 cursor-pointer ${approveStatus === s ? "border-emerald-500 bg-white text-emerald-800" : "border-slate-200 bg-white/60 text-slate-600"}`}>
                            <input type="radio" className="mr-1.5 accent-emerald-600" checked={approveStatus === s} onChange={() => setApproveStatus(s)} />
                            {s === "confirmed" ? "Đã xác nhận" : "Chờ xác nhận"}
                          </label>
                        ))}
                      </div>
                      <textarea
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        rows={2}
                        maxLength={2000}
                        placeholder="Ghi chú gửi partner (không bắt buộc)"
                        value={closingNote}
                        onChange={(e) => setClosingNote(e.target.value)}
                      />
                      <div className="flex justify-end gap-2">
                        <button type="button" disabled={busy !== null} onClick={() => setApproveOpen(false)} className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-300 cursor-pointer">
                          Thôi
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void approve()}
                          className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                        >
                          {busy === "approve" ? "Đang tạo đơn…" : "Tạo đơn"}
                        </button>
                      </div>
                    </div>
                  ) : rejectOpen ? (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 space-y-2">
                      <p className="text-sm font-bold text-rose-900">Từ chối yêu cầu — partner sẽ thấy lý do</p>
                      {REJECT_OPTIONS.map((o) => (
                        <label key={o.code} className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input type="radio" className="accent-rose-600" checked={rejectCode === o.code} onChange={() => setRejectCode(o.code)} />
                          {o.label}
                        </label>
                      ))}
                      <textarea
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                        rows={2}
                        maxLength={300}
                        placeholder={rejectCode === "other" ? "Nhập lý do (bắt buộc)" : "Ghi thêm cho partner (không bắt buộc)"}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                      />
                      <div className="flex justify-end gap-2">
                        <button type="button" disabled={busy !== null} onClick={() => setRejectOpen(false)} className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-300 cursor-pointer">
                          Thôi
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null || !rejectCode || (rejectCode === "other" && !rejectReason.trim())}
                          onClick={() => void reject()}
                          className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                        >
                          {busy === "reject" ? "Đang từ chối…" : "Từ chối"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setApproveOpen(true)}
                        className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-xs cursor-pointer"
                      >
                        ✅ Duyệt tạo đơn
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectOpen(true)}
                        className="py-2.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 font-bold text-sm cursor-pointer"
                      >
                        ❌ Từ chối
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/** Closed request: outcome, who / where / when, and the bookings it created. */
const DecisionBox: React.FC<{ request: BookingRequest; canCommission: boolean }> = ({ request: r, canCommission }) => {
  const d = r.decision;
  const who = d?.by?.name ?? (d?.by ? `#${d.by.id}` : null);
  return (
    <div className={`p-4 rounded-xl border space-y-2 ${STATUS_TONE[r.status]}`}>
      <p className="text-sm font-bold">
        {STAFF_STATUS_LABEL[r.status]}
        {d?.via ? ` ${DECISION_VIA_LABEL[d.via] ?? ""}` : ""}
        {who ? ` · ${who}` : ""}
        {d?.at ? ` · ${vnLong(d.at)}` : ""}
      </p>
      {r.status === "rejected" && (d?.rejectLabel || d?.rejectReason) && (
        <p className="text-xs">
          Lý do: <b>{d?.rejectLabel}</b>
          {d?.rejectReason ? ` — ${d.rejectReason}` : ""}
        </p>
      )}
      {r.status === "expired" && <p className="text-xs">Yêu cầu không được xử lý trước hạn {vnShort(r.expiresAt)} nên đã tự đóng.</p>}
      {(r.bookings?.length ?? 0) > 0 ? (
        <div className="space-y-1.5 pt-1">
          {r.bookings!.map((b) => (
            <a key={b.id} href={bookingLink(b.id)} className="block rounded-lg bg-white border border-slate-200 px-3 py-2 hover:border-emerald-300 text-slate-800">
              <span className="flex justify-between text-xs font-bold">
                <span className="font-mono text-emerald-700">#{b.id}</span>
                <span>{vnd(b.totalPrice)}</span>
              </span>
              <span className="block text-[11px] text-slate-600">
                {r.bookings!.length > 1 ? `Chặng ${b.segmentIndex + 1} · ` : ""}
                {b.roomName ?? b.roomId} · {vnShort(b.checkinAt)} → {vnShort(b.checkoutAt)}
              </span>
              {canCommission && (
                <span className={`block text-[11px] font-bold ${COMMISSION_STATUS_TONE[b.commissionStatus]}`}>
                  Hoa hồng {vnd(b.commission)} · {COMMISSION_STATUS_LABEL[b.commissionStatus]}
                </span>
              )}
            </a>
          ))}
        </div>
      ) : (
        r.bookingIds.length > 0 && (
          <p className="text-xs">
            Đơn đã tạo:{" "}
            {r.bookingIds.map((id, i) => (
              <React.Fragment key={id}>
                {i > 0 && ", "}
                <a href={bookingLink(id)} className="font-mono font-bold underline">
                  #{id}
                </a>
              </React.Fragment>
            ))}
          </p>
        )
      )}
      {canCommission && r.commissionSummary && (
        <p className="text-[11px] text-slate-700">
          Hoa hồng: tạm tính {vnd(r.commissionSummary.provisional)} · đủ điều kiện {vnd(r.commissionSummary.earned)} · không tính {vnd(r.commissionSummary.void)}
        </p>
      )}
    </div>
  );
};
