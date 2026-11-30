"use client";
/**
 * Freshness audit (2026-11-30): the booking form's price comes from Booking Core, not from the cached rules.
 * The local estimate (lib/pricing.ts) knows list prices + surcharges but not calendar date prices (rate_overrides)
 * and may run on rules cached earlier in the shift. This asks Core (POST /api/availability/search, no-store) for the
 * selected room and returns its subtotal BEFORE promotions (base + surcharges + extra hours + extra guests), so the
 * form shows exactly what Core will charge once the chosen promotion is subtracted. null while loading / on error →
 * callers keep the local estimate.
 */
import { useEffect, useState } from "react";

export interface CoreRoomPrice {
  basePrice: number;
  subtotal: number;
}

export function useCoreRoomPrice(input: {
  roomId: string | null | undefined;
  roomClass: string | null | undefined;
  bookingType: string;
  checkinAt: Date | null | undefined;
  checkoutAt: Date | null | undefined;
  earlyCheckinHours: number;
  lateCheckoutHours: number;
  numGuests: number;
  /** custom bookings are priced by staff → no Core lookup */
  enabled?: boolean;
}): CoreRoomPrice | null {
  const { roomId, roomClass, bookingType, checkinAt, checkoutAt, earlyCheckinHours, lateCheckoutHours, numGuests, enabled = true } = input;
  const [price, setPrice] = useState<CoreRoomPrice | null>(null);
  const inIso = checkinAt && !Number.isNaN(checkinAt.getTime()) ? checkinAt.toISOString() : "";
  const outIso = checkoutAt && !Number.isNaN(checkoutAt.getTime()) ? checkoutAt.toISOString() : "";

  useEffect(() => {
    setPrice(null);
    if (!enabled || !roomId || !inIso || !outIso || bookingType === "custom" || outIso <= inIso) return;
    const ac = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/availability/search", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingType, checkinAt: inIso, checkoutAt: outIso, earlyCheckinHours, lateCheckoutHours, numGuests, ...(roomClass ? { roomClass } : {}) }),
          signal: ac.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { rooms?: { room: { id: string }; price: { basePrice: number; subtotal: number } | null }[] };
        const hit = data.rooms?.find((r) => r.room.id === roomId)?.price;
        if (hit && typeof hit.subtotal === "number") setPrice({ basePrice: hit.basePrice, subtotal: hit.subtotal });
      } catch {
        /* keep the local estimate */
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [enabled, roomId, roomClass, bookingType, inIso, outIso, earlyCheckinHours, lateCheckoutHours, numGuests]);

  return price;
}
