"use client";

import { useEffect, useState } from "react";
import type { Room } from "@/types";
import { getCachedRoomsClient, setCachedRoomsClient } from "./localCache";

/**
 * RP-3: active rooms from the localStorage cache, else GET /api/rooms (then cached). `enabled = false` skips the
 * fetch so screens that don't need rooms behave exactly as before.
 */
export function useRooms(enabled = true): Room[] {
  const [rooms, setRooms] = useState<Room[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const cached = getCachedRoomsClient();
    if (cached) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one read of the localStorage room cache after mount
      setRooms(cached);
      return;
    }
    let alive = true;
    fetch("/api/rooms")
      .then((res) => (res.ok ? (res.json() as Promise<{ rooms?: Room[] }>) : null))
      .then((data) => {
        if (!alive || !data?.rooms) return;
        setRooms(data.rooms);
        setCachedRoomsClient(data.rooms);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled]);
  return rooms;
}

/** RP-3: room id → room number (falls back to nothing; callers show the id). */
export const roomNumberMap = (rooms: Room[]): Record<string, string> => Object.fromEntries(rooms.map((r) => [r.id, r.room_number]));
