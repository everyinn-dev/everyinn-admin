"use client";
/**
 * PTN-P9 (owner 2026-12-13) — "Giá chốt & hoa hồng" of a partner booking, quản lí only. The booking keeps its real
 * type; the quản lí sets the agreed price and/or the commission in absolute VND with a reason. One Idempotency-Key
 * per intent (reused on retry), expectedVersion = the booking version; 409 → warning + refetch. History below.
 */
import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { useToast } from "@/components/ui/Toast";
import { newIntentKey } from "@/components/partner/intentKey";
import type { PartnerMoneyHistoryItem, PartnerMoneyKind } from "@/lib/partnerMoney";
import { vnd, vnShort } from "./format";

const KIND_LABEL: Record<PartnerMoneyKind, string> = { agreed: "Giá chốt", commission: "Hoa hồng" };

export const PartnerMoneyCard: React.FC<{
  bookingId: string;
  status: string;
  version: number | undefined;
  agreedTotal: number;
  commission: number;
  commissionManual: boolean;
  onRefetch: () => Promise<void> | void;
}> = ({ bookingId, status, version, agreedTotal, commission, commissionManual, onRefetch }) => {
  const toast = useToast();
  const [editing, setEditing] = useState<PartnerMoneyKind | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<PartnerMoneyHistoryItem[] | null>(null);
  const intentRef = useRef<{ target: string; key: string } | null>(null);
  const live = status !== "cancelled" && status !== "no_show";

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/partner-money`, { cache: "no-store" })
      .then(async (res) => (res.ok ? ((await res.json()) as { items: PartnerMoneyHistoryItem[] }).items : []))
      .catch(() => [] as PartnerMoneyHistoryItem[])
      .then((items) => {
        if (alive) setHistory(items);
      });
    return () => {
      alive = false;
    };
  }, [bookingId, version]);

  const open = (kind: PartnerMoneyKind) => {
    setEditing(kind);
    setAmount(String(kind === "agreed" ? agreedTotal : commission));
    setReason("");
  };

  const save = async () => {
    if (!editing) return;
    const value = Number(amount.replace(/[^\d]/g, ""));
    if (!Number.isInteger(value) || amount.trim() === "") return toast.warning("Nhập số tiền (VND).", KIND_LABEL[editing]);
    if (editing === "commission" && value > agreedTotal) return toast.warning("Hoa hồng không được lớn hơn giá chốt.", "Hoa hồng");
    if (!reason.trim()) return toast.warning("Vui lòng nhập lý do.", KIND_LABEL[editing]);
    if (version === undefined) return void onRefetch();
    const target = `${bookingId}:${editing}:${value}:${reason.trim()}:${version}`;
    if (intentRef.current?.target !== target) intentRef.current = { target, key: newIntentKey(`ptn-money-${editing}`) };
    setSaving(true);
    try {
      const res = await apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/partner-money`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "Idempotency-Key": intentRef.current.key },
        body: JSON.stringify({ kind: editing, amount: value, reason: reason.trim(), expectedVersion: version }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      if (!res.ok) {
        if (res.status === 409) {
          toast.warning("Đơn vừa được thay đổi. Đã tải lại dữ liệu mới nhất, vui lòng kiểm tra rồi sửa lại.", "Xung đột dữ liệu");
          await onRefetch();
        } else {
          toast.error(data.error || "Không lưu được.", KIND_LABEL[editing]);
        }
        return;
      }
      toast.success(`Đã cập nhật ${KIND_LABEL[editing].toLowerCase()}: ${vnd(value)}.`, KIND_LABEL[editing]);
      setEditing(null);
      intentRef.current = null;
      await onRefetch();
    } catch {
      toast.error("Mất kết nối. Vui lòng thử lại.", KIND_LABEL[editing]);
    } finally {
      setSaving(false);
    }
  };

  const btn = "min-h-10 sm:min-h-0 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer disabled:opacity-50";
  return (
    <div className="p-4 rounded-xl bg-white border border-indigo-200 space-y-2 shadow-xs">
      <span className="text-xs font-bold text-indigo-700 uppercase tracking-wider">Giá chốt & hoa hồng partner</span>
      <div className="grid grid-cols-2 gap-2">
        <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 min-w-0">
          <div className="text-[11px] text-slate-500">Giá chốt</div>
          <div className="text-sm font-bold text-emerald-700 tabular-nums">{vnd(agreedTotal)}</div>
          {live && (
            <button type="button" disabled={saving} onClick={() => open("agreed")} className="mt-1 py-1 text-xs font-bold text-indigo-700 hover:underline cursor-pointer">
              ✏️ Sửa
            </button>
          )}
        </div>
        <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 min-w-0">
          <div className="text-[11px] text-slate-500">Hoa hồng {commissionManual ? "(sửa tay)" : "(theo %)"}</div>
          <div className="text-sm font-bold text-indigo-700 tabular-nums">{vnd(commission)}</div>
          {live && (
            <button type="button" disabled={saving} onClick={() => open("commission")} className="mt-1 py-1 text-xs font-bold text-indigo-700 hover:underline cursor-pointer">
              ✏️ Sửa
            </button>
          )}
        </div>
      </div>

      {editing && (
        <div className="space-y-2 p-2.5 rounded-lg bg-indigo-50/50 border border-indigo-200">
          <label className="block space-y-1 text-[11px] text-slate-600">
            <span>{KIND_LABEL[editing]} mới (VND)</span>
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="numeric"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-base sm:text-sm font-mono bg-white tabular-nums"
            />
          </label>
          {editing === "agreed" && (
            <p className="text-[11px] text-slate-500">Tổng tiền đơn đổi theo đúng phần chênh. Hoa hồng {commissionManual ? "giữ số đã sửa tay" : "tự tính lại theo %"}.</p>
          )}
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            placeholder="Lý do (bắt buộc)"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-base sm:text-xs bg-white"
          />
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setEditing(null)} className={`${btn} bg-white text-slate-600 border-slate-300`}>
              Huỷ
            </button>
            <button type="button" disabled={saving} onClick={() => void save()} className={`${btn} bg-emerald-600 text-white border-emerald-600`}>
              {saving ? "Đang lưu…" : "Lưu"}
            </button>
          </div>
        </div>
      )}

      {history && history.length > 0 && (
        <ul className="pt-1 border-t border-slate-100 space-y-1">
          {history.map((h, i) => (
            <li key={`${h.at}-${i}`} className="text-[11px] text-slate-600">
              <span className="font-semibold text-slate-800">{KIND_LABEL[h.kind]}</span> {vnd(h.before)} → <span className="font-bold">{vnd(h.after)}</span> · {h.by ?? "—"} · {vnShort(h.at)}
              {h.reason ? <span className="text-slate-500"> · “{h.reason}”</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
