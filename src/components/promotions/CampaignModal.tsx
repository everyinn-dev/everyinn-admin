"use client";

/** PC-1: create / edit a campaign (Admin-only grouping of promotions; never shown to guests). */
import React, { useState } from "react";
import type { PromotionCampaign } from "@/types/promotions";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";

const todayVn = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

export function CampaignModal({ isOpen, onClose, campaign, onSaved }: { isOpen: boolean; onClose: () => void; campaign: PromotionCampaign | null; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const cur = isOpen ? (campaign?.id ?? "new") : null;
  if (cur !== key) {
    setKey(cur);
    setName(campaign?.name ?? "");
    setDescription(campaign?.description ?? "");
    setStartDate(campaign?.startDate ?? (campaign ? "" : todayVn()));
    setEndDate(campaign?.endDate ?? "");
    setIsActive(campaign?.isActive ?? true);
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.warning("Vui lòng nhập tên chiến dịch.", "Thiếu tên");
    if (startDate && endDate && startDate > endDate) return toast.warning("Ngày bắt đầu phải trước ngày kết thúc.", "Ngày không hợp lệ");
    try {
      setSaving(true);
      const body = { name: name.trim(), description: description.trim() || null, startDate: startDate || null, endDate: endDate || null, isActive, version: campaign?.version };
      const res = await fetch(campaign ? `/api/promotions/campaigns/${campaign.id}` : "/api/promotions/campaigns", {
        method: campaign ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Không lưu được chiến dịch.");
      toast.success(campaign ? "Đã cập nhật chiến dịch." : "Đã tạo chiến dịch.", "Thành công");
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message, "Lỗi");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={campaign ? "Sửa chiến dịch" : "Tạo chiến dịch"} maxWidth="lg">
      <form onSubmit={submit} className="space-y-4 text-slate-800">
        <Input label="Tên chiến dịch *" placeholder="VD: Ưu đãi cuối năm 2026" value={name} onChange={(e) => setName(e.target.value)} required />
        <Input label="Ghi chú nội bộ" placeholder="VD: −15% mọi hạng, CN không giảm combo, T6 không giảm theo ngày" value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-bold text-slate-700">
            Từ ngày
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-bold" />
          </label>
          <label className="text-xs font-bold text-slate-700">
            Đến ngày
            <input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className="mt-1 w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-bold" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="w-4 h-4 rounded text-emerald-600" />
          Đang chạy (tắt = mọi ưu đãi trong chiến dịch ngừng áp dụng)
        </label>
        <p className="text-[11px] text-slate-500">
          Chiến dịch chỉ dùng trong Admin để gom các ưu đãi cùng đợt. Khách, landing và AI lễ tân chỉ thấy từng ưu đãi, không thấy chiến dịch.
        </p>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Đóng
          </Button>
          <Button type="submit" variant="primary" isLoading={saving}>
            {campaign ? "Lưu" : "Tạo chiến dịch"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
