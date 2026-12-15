"use client";

import { useAdminStaff } from "@/components/layout/AdminShell";
import { can } from "@/lib/rbac";
import React, { useCallback, useEffect, useState } from "react";
import { agentApi, AgentApiError, type BookingCheckinLinkResult, type BookingDoorCodeResult } from "@/lib/agentApi";
import {
  formatBookingDoorCodeCopyText,
  formatVnRevealTime,
  isoToVnLocalInput,
  normalizeDoorCode,
  ROOM_BY_ID,
  vnLocalInputToIso,
} from "@/lib/doorCodeUtils";
import { useToast } from "@/components/ui/Toast";

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== "undefined") {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    try {
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      return ok;
    } catch {
      document.body.removeChild(el);
    }
  }
  return false;
}

/**
 * Copies text that is still being fetched. Safari (iPhone / iPad) only lets a page write the clipboard inside the
 * click itself: `writeText` after an `await fetch` throws NotAllowedError. `clipboard.write` with a ClipboardItem
 * whose value is a Promise is started inside the click and filled in when the fetch resolves (Safari, Chrome, Edge).
 * Returns null when that path is unavailable / refused, so the caller falls back to `copyTextToClipboard`.
 */
function startLazyClipboardWrite(text: Promise<string | null>): Promise<boolean> | null {
  if (typeof navigator === "undefined" || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") return null;
  try {
    const blob = text.then((t) => {
      if (t === null) throw new Error("no text");
      return new Blob([t], { type: "text/plain" });
    });
    return navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]).then(
      () => true,
      () => false,
    );
  } catch {
    return null;
  }
}

const ROOM_SOURCE_LABEL: Record<string, string> = {
  override: "mã riêng",
  range: "theo khoảng ngày",
  default: "hộp khóa cố định",
};

/**
 * Door codes for one booking inside BookingDetailDrawer (CI-2):
 * - manager AND receptionist see/copy the gate + room code that apply (booking's own → period code → branch/room
 *   default) and copy the ready-to-send message with the guest's check-in page link (no codes in it);
 * - only the manager sets the booking's own codes / reveal times, "Hiện ngay" or "Về mặc định" (owner 2026-12-13).
 * The vault itself (branch gate codes, room codes) stays manager-only in the Mã cửa modal.
 */
export function DoorCodeCard({
  bookingId,
  roomId,
  checkinAt,
  checkoutAt,
  status,
}: {
  bookingId: string;
  roomId: string;
  checkinAt: string;
  checkoutAt: string;
  status?: string;
}) {
  const toast = useToast();
  const canManage = can(useAdminStaff()?.role, "door_codes.manage");
  const [data, setData] = useState<BookingDoorCodeResult | null>(null);
  const [reveal, setReveal] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [gateInput, setGateInput] = useState("");
  const [roomInput, setRoomInput] = useState("");
  const [gateAt, setGateAt] = useState("");
  const [roomAt, setRoomAt] = useState("");
  const [note, setNote] = useState("");
  const [link, setLink] = useState<BookingCheckinLinkResult | null>(null);
  const [manualCopy, setManualCopy] = useState<string | null>(null);

  const qs = `roomId=${encodeURIComponent(roomId)}&checkinAt=${encodeURIComponent(new Date(checkinAt).toISOString())}&checkoutAt=${encodeURIComponent(new Date(checkoutAt).toISOString())}`;

  const load = useCallback(
    async (withCodes: boolean) => {
      try {
        const r = await agentApi<BookingDoorCodeResult>(`bookings/${encodeURIComponent(bookingId)}/door-code?${qs}${withCodes ? "&reveal=1" : ""}`);
        setData(r.data);
        setUnavailable(false);
      } catch {
        setUnavailable(true);
      }
    },
    [bookingId, qs],
  );

  useEffect(() => {
    void load(reveal);
  }, [load, reveal]);

  const openEditor = () => {
    setGateInput("");
    setRoomInput("");
    setGateAt(isoToVnLocalInput(data?.reveal?.gateVisibleFrom));
    setRoomAt(isoToVnLocalInput(data?.reveal?.roomVisibleFrom));
    setNote(data?.overrideNote ?? "");
    setEditing(true);
  };

  const flash = (key: string) => {
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleCopy = async (part: "gate" | "lockbox" | "both") => {
    let gateCode = data?.gateCode ?? null;
    let lockboxCode = data?.lockboxCode ?? null;
    if (!reveal) {
      try {
        const r = await agentApi<BookingDoorCodeResult>(`bookings/${encodeURIComponent(bookingId)}/door-code?${qs}&reveal=1`);
        gateCode = r.data?.gateCode ?? null;
        lockboxCode = r.data?.lockboxCode ?? null;
      } catch {
        toast.error("Không lấy được mã đầy đủ để sao chép.");
        return;
      }
    }
    const roomNumber = ROOM_BY_ID.get(roomId)?.number ?? roomId;
    const text = part === "gate" ? gateCode : part === "lockbox" ? lockboxCode : formatBookingDoorCodeCopyText({ roomNumber, gateCode, lockboxCode });
    if (!text) {
      toast.error("Chưa có mã để sao chép.");
      return;
    }
    if (await copyTextToClipboard(text)) {
      flash(part);
      toast.success(part === "both" ? "Đã sao chép trọn bộ mã cửa." : "Đã sao chép mã.");
    } else toast.error("Không sao chép được.");
  };

  /** Runs one write; 409 (someone else changed it) → warn + reload, as everywhere in Admin. */
  const run = async (key: string, fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(okMsg);
      await load(reveal);
      return true;
    } catch (e) {
      if (e instanceof AgentApiError && e.status === 409) {
        toast.warning("Mã cửa của đơn vừa được người khác đổi. Đã tải lại, bạn kiểm tra rồi thao tác lại nhé.");
        await load(reveal);
      } else toast.error(e instanceof AgentApiError ? e.message : "Không thực hiện được.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    const body: Record<string, unknown> = { expectedVersion: data?.overrideVersion ?? 0 };
    if (gateInput.trim()) {
      const c = normalizeDoorCode(gateInput);
      if (!c) return toast.error("Mã cổng chỉ gồm số 0-9, * hoặc #, dài 3 đến 12 ký tự.");
      body.gateCode = c;
    }
    if (roomInput.trim()) {
      const c = normalizeDoorCode(roomInput);
      if (!c) return toast.error("Mã phòng chỉ gồm số 0-9, * hoặc #, dài 3 đến 12 ký tự.");
      body.roomCode = c;
    }
    const gateIso = gateAt ? vnLocalInputToIso(gateAt) : null;
    const roomIso = roomAt ? vnLocalInputToIso(roomAt) : null;
    // only send a time that differs from what the guest page already uses
    if (gateIso && gateIso !== data?.reveal?.gateVisibleFrom) body.gateRevealAt = gateIso;
    if (roomIso && roomIso !== data?.reveal?.roomVisibleFrom) body.roomRevealAt = roomIso;
    if (note.trim() !== (data?.overrideNote ?? "")) body.note = note.trim() || null;
    if (Object.keys(body).length === 1) {
      setEditing(false);
      return;
    }
    const ok = await run(
      "save",
      () => agentApi(`bookings/${encodeURIComponent(bookingId)}/door-code`, { method: "PUT", body }),
      "Đã lưu mã / giờ hiện cho booking này.",
    );
    if (ok) setEditing(false);
  };

  const revealNow = (parts: "gate" | "both") =>
    run(
      `now-${parts}`,
      () =>
        agentApi(`bookings/${encodeURIComponent(bookingId)}/door-code/reveal-now`, {
          method: "POST",
          body: { parts, expectedVersion: data?.overrideVersion ?? 0 },
        }),
      parts === "gate" ? "Khách đã thấy mã cổng trên trang nhận phòng." : "Khách đã thấy cả mã cổng và mã phòng.",
    );

  const resetDefault = () =>
    run("reset", () => agentApi(`bookings/${encodeURIComponent(bookingId)}/door-code`, { method: "DELETE" }), "Đã quay về mã và giờ hiện mặc định của chi nhánh.");

  const getLink = async (rotate = false): Promise<BookingCheckinLinkResult | null> => {
    setBusy(rotate ? "rotate" : "link");
    try {
      const r = await agentApi<BookingCheckinLinkResult>(`bookings/${encodeURIComponent(bookingId)}/checkin-link`, {
        method: "POST",
        body: rotate ? { rotate: true } : {},
      });
      setLink(r.data);
      return r.data;
    } catch (e) {
      toast.error(e instanceof AgentApiError ? e.message : "Không tạo được link nhận phòng.");
      return null;
    } finally {
      setBusy(null);
    }
  };

  const copyMessage = async (rotate = false) => {
    setManualCopy(null);
    // start the clipboard write inside the click (before any await) — see startLazyClipboardWrite
    const linkP = getLink(rotate);
    const lazy = startLazyClipboardWrite(linkP.then((r) => r?.message ?? null));
    const l = await linkP;
    if (!l) return;
    const copied = (lazy ? await lazy : false) || (await copyTextToClipboard(l.message));
    if (copied) {
      flash("msg");
      toast.success(rotate ? "Đã đổi link (link cũ hết hiệu lực) và sao chép tin nhắn mới." : "Đã sao chép tin nhắn + link check-in. Dán gửi khách qua Zalo/IG nhé.");
    } else {
      // the browser refused every clipboard path: show the message so staff can select and copy it by hand
      setManualCopy(l.message);
      toast.warning("Trình duyệt không cho tự sao chép. Tin nhắn hiện bên dưới: chạm giữ để chọn và sao chép.");
    }
    if (l.missing.length) toast.warning(`Đơn này còn thiếu ${l.missing.map((m) => (m === "gate" ? "mã cổng" : "mã phòng")).join(" + ")}: trang khách sẽ báo "Home đang cập nhật mã".`);
  };

  const openGuestPage = async () => {
    // open the tab inside the click (popup blockers), then point it at the link
    const win = window.open("about:blank", "_blank");
    const l = link ?? (await getLink());
    if (!l) {
      win?.close();
      return;
    }
    if (win) {
      win.opener = null;
      win.location.href = l.url;
    } else window.open(l.url, "_blank", "noopener");
  };

  if (unavailable) return null;

  const missing = data?.resolved.missing ?? [];
  const gateOwn = data?.resolved.gate?.source === "override";
  const roomSource = data?.resolved.room?.source ?? (data?.resolved.lockbox ? "default" : null);
  const hasOwn = Boolean(gateOwn || roomSource === "override" || data?.reveal?.gateCustom || data?.reveal?.roomCustom);
  const canLink = !status || status === "confirmed" || status === "checked_in";
  const rv = data?.reveal;
  const btn = "min-h-10 sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-lg border text-xs sm:text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

  const codeTile = (
    key: "gate" | "lockbox",
    title: string,
    sub: string,
    has: boolean,
    code: string | null,
    visibleNow?: boolean,
    from?: string,
    custom?: boolean,
  ) => (
    <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-slate-500 text-[11px]">
            {title} {sub && <span className="text-slate-400">· {sub}</span>}
          </p>
          <p className={`font-mono text-sm font-extrabold tabular-nums mt-0.5 ${has ? "text-slate-900" : "text-rose-700 text-xs font-sans"}`}>
            {has ? (reveal ? code : "••••") : "Chưa có"}
          </p>
        </div>
        <button
          type="button"
          disabled={!has}
          onClick={() => void handleCopy(key)}
          aria-label={`Sao chép ${title.toLowerCase()}`}
          className={`${btn} shrink-0 ${
            copiedKey === key ? "bg-emerald-600 text-white border-emerald-600" : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300"
          }`}
        >
          {copiedKey === key ? "Đã copy" : "Copy"}
        </button>
      </div>
      {from && (
        <p className={`text-[11px] ${visibleNow ? "text-emerald-700 font-semibold" : "text-slate-500"}`}>
          {visibleNow ? "👁 Khách đang thấy" : `🔒 Khách thấy lúc ${formatVnRevealTime(from)}`}
          {custom && <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">giờ riêng</span>}
        </p>
      )}
    </div>
  );

  return (
    <div className={`p-3.5 rounded-xl border shadow-xs space-y-2.5 ${hasOwn ? "bg-amber-50/40 border-amber-300" : "bg-slate-50 border-slate-200"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <svg className="w-4 h-4 text-emerald-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"
            />
          </svg>
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Mã cửa</span>
          {hasOwn && <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">Đã chỉnh riêng</span>}
        </div>
        <button type="button" onClick={() => setReveal((v) => !v)} className="py-2 -my-2 px-1 text-xs sm:text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
          {reveal ? "Ẩn mã" : "Hiện mã"}
        </button>
      </div>

      {data?.overrideNote && (
        <div className="px-2.5 py-1.5 rounded-lg bg-amber-100/80 border border-amber-300 text-[11px] text-amber-950">
          <strong>Ghi chú:</strong> {data.overrideNote}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {codeTile("gate", "Mã cổng", gateOwn ? "mã riêng" : "chi nhánh", !!data.resolved.gate, data.gateCode, rv?.gateVisibleNow, rv?.gateVisibleFrom, rv?.gateCustom)}
          {codeTile("lockbox", "Mã phòng", roomSource ? (ROOM_SOURCE_LABEL[roomSource] ?? "") : "", !!data.resolved.lockbox, data.lockboxCode, rv?.roomVisibleNow, rv?.roomVisibleFrom, rv?.roomCustom)}
        </div>
      )}

      {missing.length > 0 && (
        <p className="text-[11px] text-amber-800">
          Thiếu {missing.map((m) => (m === "gate" ? "mã cổng" : "mã phòng")).join(" + ")}.{" "}
          {canManage ? "Nhập mã riêng cho đơn bên dưới, hoặc bổ sung trong cửa sổ Mã cửa." : "Báo quản lý bổ sung mã."}
        </p>
      )}

      {data && (
        <div className="flex flex-wrap gap-1.5">
          {canManage && !rv?.gateVisibleNow && (
            <button type="button" disabled={!!busy} onClick={() => void revealNow("gate")} className={`${btn} bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50`}>
              {busy === "now-gate" ? "Đang mở…" : "🔓 Hiện ngay mã cổng"}
            </button>
          )}
          {canManage && !(rv?.gateVisibleNow && rv?.roomVisibleNow) && (
            <button type="button" disabled={!!busy} onClick={() => void revealNow("both")} className={`${btn} bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50`}>
              {busy === "now-both" ? "Đang mở…" : "🔓 Hiện ngay cả 2"}
            </button>
          )}
          {canManage && (
            <button type="button" disabled={!!busy} onClick={() => (editing ? setEditing(false) : openEditor())} className={`${btn} bg-white text-slate-700 border-slate-300 hover:bg-slate-100`}>
              {editing ? "Đóng chỉnh sửa" : "✏️ Mã riêng / giờ hiện"}
            </button>
          )}
          {canManage && hasOwn && (
            <button type="button" disabled={!!busy} onClick={() => void resetDefault()} className={`${btn} bg-white text-rose-700 border-rose-200 hover:bg-rose-50`}>
              Về mặc định
            </button>
          )}
          {(data.resolved.gate || data.resolved.lockbox) && (
            <button
              type="button"
              onClick={() => void handleCopy("both")}
              className={`${btn} ${copiedKey === "both" ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-slate-700 border-slate-300 hover:bg-emerald-50"}`}
            >
              {copiedKey === "both" ? "Đã sao chép" : "Copy cổng + phòng"}
            </button>
          )}
        </div>
      )}

      {canManage && editing && data && (
        <div className="space-y-2 p-2.5 rounded-lg bg-white border border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-1 text-[11px] text-slate-600">
              <span>Mã cổng riêng {gateOwn ? "(đang có, nhập để đổi)" : "(bỏ trống = mã chi nhánh)"}</span>
              <input
                value={gateInput}
                onChange={(e) => setGateInput(e.target.value)}
                placeholder="VD: 2580#"
                inputMode="tel"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-base sm:text-sm font-mono bg-white"
              />
            </label>
            <label className="space-y-1 text-[11px] text-slate-600">
              <span>Mã phòng riêng {roomSource === "override" ? "(đang có, nhập để đổi)" : "(bỏ trống = mã của phòng)"}</span>
              <input
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                placeholder="VD: 1234"
                inputMode="tel"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-base sm:text-sm font-mono bg-white"
              />
            </label>
            <label className="space-y-1 text-[11px] text-slate-600">
              <span>Khách thấy mã cổng từ (mặc định {rv?.defaults.gateMinutesBefore ?? 120}′ trước giờ nhận)</span>
              <input
                type="datetime-local"
                step={300}
                value={gateAt}
                onChange={(e) => setGateAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-base sm:text-sm bg-white tabular-nums"
              />
            </label>
            <label className="space-y-1 text-[11px] text-slate-600">
              <span>Khách thấy mã phòng từ (mặc định {rv?.defaults.roomMinutesBefore ?? 15}′ trước giờ nhận)</span>
              <input
                type="datetime-local"
                step={300}
                value={roomAt}
                onChange={(e) => setRoomAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-base sm:text-sm bg-white tabular-nums"
              />
            </label>
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Ghi chú cho lễ tân (tuỳ chọn)"
            className="w-full px-3 py-2 sm:py-1.5 rounded-lg border border-slate-300 text-base sm:text-xs bg-white"
          />
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setEditing(false)} className={`${btn} bg-white text-slate-600 border-slate-300`}>
              Huỷ
            </button>
            <button type="button" disabled={!!busy} onClick={() => void save()} className={`${btn} bg-slate-800 text-white border-slate-800`}>
              {busy === "save" ? "Đang lưu…" : "Lưu"}
            </button>
          </div>
        </div>
      )}

      {canLink && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80">
          <button
            type="button"
            disabled={!!busy}
            onClick={() => void copyMessage()}
            className={`${btn} w-full sm:w-auto bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700`}
          >
            {busy === "link" ? "Đang tạo…" : copiedKey === "msg" ? "✓ Đã sao chép" : "📋 Sao chép tin nhắn + link check-in"}
          </button>
          <button type="button" disabled={!!busy} onClick={() => void openGuestPage()} className={`${btn} bg-white text-slate-700 border-slate-300 hover:bg-slate-100`}>
            Mở trang khách ↗
          </button>
          {link && (
            <button type="button" disabled={!!busy} onClick={() => void copyMessage(true)} className="py-2 px-1 text-xs sm:text-[11px] font-semibold text-slate-500 hover:text-rose-700 hover:underline cursor-pointer">
              Đổi link (gửi nhầm người)
            </button>
          )}
          {manualCopy && (
            <textarea
              readOnly
              aria-label="Tin nhắn + link check-in để sao chép"
              value={manualCopy}
              rows={5}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full mt-1 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-slate-800"
            />
          )}
        </div>
      )}
    </div>
  );
}
