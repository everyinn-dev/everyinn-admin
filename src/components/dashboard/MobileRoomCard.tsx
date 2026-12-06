"use client";

import React from "react";
import Link from "next/link";
import { GanttBlockItem, GanttBookingItem, GanttRoomData } from "@/types";
import { Badge } from "../ui/Badge";
import { PartnerBadge } from "../partnerRequests/PartnerBadge";
import { activeBlockNow, blockPhase, formatVn, roomBlockTypeOf } from "@/lib/roomBlocks";

interface MobileRoomCardProps {
  room: GanttRoomData;
  currentDate: string;
  onBookingClick: (booking: GanttBookingItem) => void;
  /** Opens the room-lock drawer (view / reopen). */
  onBlockClick?: (block: GanttBlockItem) => void;
}

export const MobileRoomCard: React.FC<MobileRoomCardProps> = ({
  room,
  currentDate,
  onBookingClick,
  onBlockClick,
}) => {
  const formatTime = (iso: string) => formatVn(iso, { hour: "2-digit", minute: "2-digit" });
  // Blocks of this day that are still current or upcoming (ended ones are history).
  const blocks = (room.blocks ?? []).filter((b) => blockPhase(b) !== "ended");
  const lockedNow = activeBlockNow(room.blocks);

  const isOccupiedNow = room.bookings.some((b) => {
    const now = Date.now();
    const start = new Date(b.checkinAt).getTime();
    const end = new Date(b.checkoutAt).getTime();
    return now >= start && now <= end && b.status !== "cancelled";
  });

  return (
    <div className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-3 shadow-2xs">
      {/* Room Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-300 font-mono font-extrabold text-slate-900 flex items-center justify-center text-xs shadow-2xs">
            {room.roomNumber}
          </div>
          <span className="text-xs font-medium text-slate-500">
            Tầng {room.floor}
          </span>
          <Badge roomClass={room.roomClass} size="sm" />
        </div>

        <div className="flex items-center gap-1.5">
          {isOccupiedNow ? (
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
              Đang có khách
            </span>
          ) : lockedNow ? (
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">
              🔒 Đang khoá
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
              Phòng trống
            </span>
          )}
        </div>
      </div>

      {/* Room locks (maintenance / stop-sell / owner stay / deep cleaning) */}
      {blocks.length > 0 && (
        <div className="space-y-1.5">
          {blocks.map((b) => {
            const t = roomBlockTypeOf(b.blockType);
            const upcoming = blockPhase(b) === "upcoming";
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onBlockClick?.(b)}
                className="w-full p-2.5 rounded-lg bg-amber-50 border border-amber-300 hover:bg-amber-100 flex items-center justify-between text-xs text-left cursor-pointer active:scale-[0.99] transition-transform"
              >
                <span className="truncate">
                  <span className="font-bold text-amber-950">
                    {t.icon} {upcoming ? "Sắp khoá" : "Đang khoá"} · {t.label}
                  </span>
                  {b.reason && <span className="block text-[11px] text-amber-900/80 truncate">{b.reason}</span>}
                </span>
                <span className="font-mono text-[11px] text-amber-900 shrink-0 pl-2">
                  {formatVn(b.blockedFrom)} → {formatVn(b.blockedTo)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Bookings on this date */}
      {room.bookings.length === 0 ? (
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-center">
          <span className="text-[11px] text-slate-500">Không có lịch đặt hôm nay</span>
        </div>
      ) : (
        <div className="space-y-1.5">
          {room.bookings.map((booking) => (
            <div
              key={booking.id}
              onClick={() => onBookingClick(booking)}
              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-slate-300 hover:bg-slate-100/70 flex items-center justify-between text-xs cursor-pointer active:scale-[0.99] transition-transform"
            >
              <div className="flex items-center gap-2 truncate">
                <Badge type={booking.bookingType} size="sm" />
                <span className="font-bold text-slate-900 truncate">
                  {booking.guestName}
                </span>
                <PartnerBadge partner={booking.partner} size="xs" className="shrink-0 max-w-[110px]" />
                {booking.housekeeper && (
                  <span className="shrink-0 max-w-[110px] truncate px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-[10px] font-bold text-emerald-700" title="Người dọn">
                    🧹 {booking.housekeeper.name ?? `#${booking.housekeeper.id}`}
                  </span>
                )}
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono text-slate-700 text-[11px] font-medium">
                  {formatTime(booking.checkinAt)} - {formatTime(booking.checkoutAt)}
                </div>
                <div className="text-emerald-700 text-[10px] font-extrabold">
                  {Number(booking.totalPrice).toLocaleString("vi-VN")} đ
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Action */}
      <div className="pt-1 flex justify-end">
        <Link
          href={`/bookings/new?roomId=${room.id}&date=${currentDate}`}
          className="text-xs text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1"
        >
          <span>+ Đặt phòng này</span>
        </Link>
      </div>
    </div>
  );
};
