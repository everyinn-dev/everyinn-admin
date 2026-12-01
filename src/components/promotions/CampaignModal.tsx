"use client";

/** PC-1/PC-2: create / edit a promotion group (Admin-only; a switch for its promotions, no dates; never shown to guests). */
import React, { useState } from "react";
import type { PromotionCampaign } from "@/types/promotions";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";


export function CampaignModal({ isOpen, onClose, campaign, onSaved }: { isOpen: boolean; onClose: () => void; campaign: PromotionCampaign | null; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const cur = isOpen ? (campaign?.id ?? "new") : null;
  if (cur !== key) {
    setKey(cur);
    setName(campaign?.name ?? "");
    setDescription(campaign?.description ?? "");
    setIsActive(campaign?.isActive ?? true);
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.warning("Vui lòng nhập tên nhóm.", "Thiếu tên");
    try {
      setSaving(true);
      const body = { name: name.trim(), description: description.trim() || null, isActive, version: campaign?.version };
      const res = await fetch(campaign ? `/api/promotions/campaigns/${campaign.id}` : "/api/promotions/campaigns", {
        method: campaign ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Không lưu được nhóm.");
      toast.success(campaign ? "Đã cập nhật nhóm." : "Đã tạo nhóm.", "Thành công");
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.message, "Lỗi");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={campaign ? "Sửa nhóm ưu đãi" : "Tạo nhóm ưu đãi"} maxWidth="lg">
      <form onSubmit={submit} className="space-y-4 text-slate-800">
        <Input label="Tên nhóm *" placeholder="VD: Ưu đãi cuối năm 2026" value={name} onChange={(e) => setName(e.target.value)} required />
        <Input label="Ghi chú nội bộ" placeholder="VD: −15% mọi hạng, CN không giảm combo, T6 không giảm theo ngày" value={description} onChange={(e) => setDescription(e.target.value)} />
        <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="w-4 h-4 rounded text-emerald-600" />
          Đang bật (tắt = mọi ưu đãi trong nhóm ngừng áp dụng)
        </label>
        <p className="text-[11px] text-slate-500">
          Nhóm chỉ dùng trong Admin để gom các ưu đãi cùng đợt và bật/tắt một lần. Ngày áp dụng đặt ở từng ưu đãi. Khách, landing và AI lễ tân chỉ thấy từng ưu đãi.
        </p>
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Đóng
          </Button>
          <Button type="submit" variant="primary" isLoading={saving}>
            {campaign ? "Lưu" : "Tạo nhóm"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
