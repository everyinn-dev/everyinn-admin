"use client";

/**
 * PC-2: "Ảnh hưởng của thay đổi" — shown before saving an edit, switching a promotion / group on or off, extending,
 * or archiving. Booking Core counts what the change touches (open holds, upcoming bookings, public or not) and states
 * the rules in plain words; the manager confirms or cancels.
 */
import React, { useEffect, useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";

export interface ImpactRequest {
  kind: "promotion" | "group";
  id: string;
  /** "Tắt ưu đãi …", "Gia hạn … đến 21/12" */
  title: string;
  /** one line on what will happen */
  summary: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface Impact {
  openHolds: number;
  upcomingBookings: number;
  usedCount?: number;
  isPublic?: boolean;
  promotions?: { id: string; name: string; isActive: boolean; isPublic: boolean }[];
  rules: string[];
}

export function ImpactConfirm({ request, onClose }: { request: ImpactRequest | null; onClose: () => void }) {
  const [impact, setImpact] = useState<Impact | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!request) return;
    let alive = true;
    setImpact(null);
    setLoadError(null);
    const url = request.kind === "group" ? `/api/promotions/campaigns/${request.id}/impact` : `/api/promotions/${request.id}/impact`;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        const data = (await r.json().catch(() => ({}))) as { impact?: Impact; error?: string };
        if (!alive) return;
        if (!r.ok || !data.impact) setLoadError(data.error || "Không tải được ảnh hưởng — vẫn có thể tiếp tục.");
        else setImpact(data.impact);
      })
      .catch(() => alive && setLoadError("Không tải được ảnh hưởng — vẫn có thể tiếp tục."));
    return () => {
      alive = false;
    };
  }, [request]);

  if (!request) return null;
  const go = async () => {
    setBusy(true);
    try {
      await request.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={request.title} maxWidth="md">
      <div className="space-y-3 text-slate-800">
        <p className="text-sm font-semibold">{request.summary}</p>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2 text-xs">
          <p className="font-extrabold text-amber-900 uppercase tracking-wide text-[11px]">Ảnh hưởng của thay đổi</p>
          {!impact && !loadError && <p className="text-slate-500">Đang kiểm tra…</p>}
          {loadError && <p className="text-rose-700">{loadError}</p>}
          {impact && (
            <>
              <ul className="space-y-1">
                <li>
                  🕒 <b>{impact.openHolds}</b> giữ phòng đang mở dùng ưu đãi này
                  {impact.openHolds > 0 ? " — khách chưa chuyển khoản sẽ được tính lại giá và báo giá mới kèm QR mới (≤ 2 phút); khách đã chuyển / gửi bill giữ giá cũ." : "."}
                </li>
                <li>
                  📒 <b>{impact.upcomingBookings}</b> booking sắp tới đã dùng — <b>không đổi giá</b>.
                </li>
                {impact.isPublic !== undefined && <li>{impact.isPublic ? "🌐 Đang công khai: web và AI lễ tân cập nhật trong ≤ 1 phút." : "🔒 Không công khai: chỉ áp khi nhập mã / nhân viên chọn."}</li>}
              </ul>
              {impact.promotions && impact.promotions.length > 0 && (
                <div>
                  <p className="font-bold text-slate-700">Ưu đãi trong chiến dịch ({impact.promotions.length}):</p>
                  <ul className="list-disc pl-5">
                    {impact.promotions.map((p) => (
                      <li key={p.id}>
                        {p.name}
                        {!p.isActive ? " (đang tắt riêng)" : ""}
                        {p.isPublic ? " · công khai" : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ul className="text-[11px] text-slate-600 list-disc pl-5">
                {impact.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Huỷ
          </Button>
          <Button type="button" variant={request.danger ? "danger" : "primary"} isLoading={busy} onClick={go}>
            {request.confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
