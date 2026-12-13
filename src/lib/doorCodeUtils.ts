/**
 * Pure door-code utilities, VN timezone range conversions, batch chunking, and secret-safe BFF audit helpers.
 * Kept alias-free so unit tests running with `node --test` can import it directly.
 */

export const DOOR_CODE_PATTERN = /^[0-9*#]{3,12}$/;

export interface RoomDisplayMeta {
  id: string;
  number: string;
  label: string;
  roomClass: "haven" | "signature" | "premier";
}

export const ROOM_CATALOG: readonly RoomDisplayMeta[] = [
  { id: "haven-101", number: "101", label: "Haven 101", roomClass: "haven" },
  { id: "sig-102", number: "102", label: "Signature 102", roomClass: "signature" },
  { id: "haven-201", number: "201", label: "Haven 201", roomClass: "haven" },
  { id: "sig-202", number: "202", label: "Signature 202", roomClass: "signature" },
  { id: "haven-301", number: "301", label: "Haven 301", roomClass: "haven" },
  { id: "sig-302", number: "302", label: "Signature 302", roomClass: "signature" },
];

/**
 * MP-3: Premier rooms of Every Inn Cầm Bá Thước (prop-02). Labels only: their lockbox rows appear once agent-core
 * lists them (it lists the rooms of ACTIVE branches only), so nothing shows before the branch goes live.
 */
export const PREMIER_ROOMS: readonly RoomDisplayMeta[] = [
  { id: "premier-pre00", number: "S00", label: "Premier S00", roomClass: "premier" },
  { id: "premier-pre01", number: "S01", label: "Premier S01", roomClass: "premier" },
  { id: "premier-pre02", number: "S02", label: "Premier S02", roomClass: "premier" },
  { id: "premier-pre03", number: "S03", label: "Premier S03", roomClass: "premier" },
];

export const ROOM_BY_ID: ReadonlyMap<string, RoomDisplayMeta> = new Map([...ROOM_CATALOG, ...PREMIER_ROOMS].map((r) => [r.id, r]));

/** Lockbox rows: the fixed prop-01 rooms + every other room agent-core reports (e.g. Premier after go-live). */
export function lockboxRooms(lockboxes: readonly { roomId: string; roomNumber?: string | null }[]): RoomDisplayMeta[] {
  const out = [...ROOM_CATALOG];
  for (const l of lockboxes) {
    if (out.some((r) => r.id === l.roomId)) continue;
    out.push(ROOM_BY_ID.get(l.roomId) ?? { id: l.roomId, number: l.roomNumber || l.roomId, label: l.roomNumber || l.roomId, roomClass: "premier" });
  }
  return out;
}

export function normalizeDoorCode(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, "");
  return DOOR_CODE_PATTERN.test(cleaned) ? cleaned : null;
}

/** Secret-safe mask matching agent-core's `maskCode`: "2580#" -> "•••0#". */
export function maskDoorCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\s+/g, "");
  if (!cleaned) return null;
  if (cleaned.length <= 2) return "••";
  return `${"•".repeat(Math.max(2, cleaned.length - 2))}${cleaned.slice(-2)}`;
}

/** Convert VN (+07:00) YYYY-MM-DD + optional HH:mm bounds into UTC ISO strings. */
export function vnDateRangeToIso(
  fromDate: string,
  toDate: string,
  fromTime = "00:00",
  toTime = "23:59",
): { validFrom: string; validUntil: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) return null;
  if (!/^\d{2}:\d{2}$/.test(fromTime) || !/^\d{2}:\d{2}$/.test(toTime)) return null;
  const fromMs = Date.parse(`${fromDate}T${fromTime}:00+07:00`);
  const untilMs = Date.parse(`${toDate}T${toTime}:59+07:00`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(untilMs) || untilMs <= fromMs) return null;
  return {
    validFrom: new Date(fromMs).toISOString(),
    validUntil: new Date(untilMs).toISOString(),
  };
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const ms = Date.parse(`${ymd}T12:00:00Z`);
  if (!Number.isFinite(ms)) return ymd;
  return new Date(ms + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

export function chunkArray<T>(items: readonly T[], size = 20): T[][] {
  if (size <= 0) return [Array.from(items)];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export interface GateCodeWindowLike {
  id: string;
  code: string;
  label: string | null;
  validFrom: string;
  validUntil: string | null;
  state: "current" | "scheduled" | "expired" | "inactive";
  source: string;
}

/** Finds active (non-inactive) gate codes overlapping the VN day `YYYY-MM-DD`, newest validFrom first. */
export function findGateCodesForVnDate<T extends GateCodeWindowLike>(gates: readonly T[], targetDate: string): T[] {
  const dayStartMs = Date.parse(`${targetDate}T00:00:00+07:00`);
  const dayEndMs = dayStartMs + 86_400_000;
  if (!Number.isFinite(dayStartMs)) return [];
  return gates
    .filter((g) => {
      if (g.state === "inactive") return false;
      const fromMs = Date.parse(g.validFrom);
      const untilMs = g.validUntil ? Date.parse(g.validUntil) : Number.POSITIVE_INFINITY;
      return fromMs < dayEndMs && untilMs > dayStartMs;
    })
    .sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom));
}

export function formatBookingDoorCodeCopyText(input: {
  roomNumber: string;
  gateCode: string | null;
  lockboxCode: string | null;
}): string {
  const parts = [`Phòng ${input.roomNumber}`];
  if (input.gateCode) parts.push(`Mã cổng: ${input.gateCode}`);
  if (input.lockboxCode) parts.push(`Hộp khóa: ${input.lockboxCode}`);
  return parts.join(" | ");
}

export interface DoorCodeAuditDescriptor {
  eventType: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
}

/**
 * Checks whether a /api/agent/* request requires manager privileges before modifying/auditing door codes.
 * Notice read/resolve routes (`GET door-codes`, `GET bookings/:id/door-code`, `POST door-codes/resolve-batch`) are open to receptionists.
 */
export function isManagerOnlyDoorCodeRoute(method: string, path: string): boolean {
  if (method === "POST" && /^door-codes\/gate$/.test(path)) return true;
  if (method === "POST" && /^door-codes\/gate\/[^/]+\/deactivate$/.test(path)) return true;
  if (method === "PUT" && /^door-codes\/lockbox\/[^/]+$/.test(path)) return true;
  if (method === "POST" && /^door-codes\/room(\/[^/]+\/deactivate)?$/.test(path)) return true;
  if (method === "GET" && /^door-codes\/audit$/.test(path)) return true;
  if ((method === "PUT" || method === "DELETE") && /^bookings\/[^/]+\/door-code$/.test(path)) return true;
  if (method === "POST" && /^bookings\/[^/]+\/door-code\/reveal-now$/.test(path)) return true;
  return false;
}

/**
 * On /api/agent/*, receptionists may read/resolve door codes and perform daily operational check-in /
 * housekeeping actions; AI Inbox, AI Config, door-code mutations, Telegram triggers, and audit logs require manager.
 */
export function isReceptionistAllowedAgentRoute(method: string, path: string): boolean {
  if (method === "GET" && /^door-codes$/.test(path)) return true;
  if (method === "GET" && /^bookings\/[^/]+\/door-code$/.test(path)) return true;
  // CI-2 (owner 2026-12-13): lễ tân copies the check-in link; the booking's own codes / reveal times / "Hiện ngay"
  // are quản lí only (agent-core enforces the same)
  if (method === "POST" && /^bookings\/[^/]+\/checkin-link$/.test(path)) return true;
  if (method === "POST" && /^door-codes\/resolve-batch$/.test(path)) return true;
  if (method === "POST" && /^ops\/booking-state\/batch$/.test(path)) return true;
  if (method === "POST" && /^ops\/bookings\/[^/]+\/(guide-message|guide-sent|housekeeping)$/.test(path)) return true;
  return false;
}

/**
 * Builds an `admin-db` `event_logs` audit descriptor for door-code actions and 403 denials.
 * Strict security invariant: NEVER includes plaintext PINs in the payload.
 */
export function buildDoorCodeAuditDescriptor(input: {
  method: string;
  path: string;
  status: number;
  body?: Record<string, unknown> | null;
  responseData?: Record<string, unknown> | null;
  staff: { id: number; role: string; full_name?: string | null };
}): DoorCodeAuditDescriptor | null {
  const { method, path, status, body, responseData, staff } = input;
  const actorMeta = {
    role: staff.role,
    staffName: staff.full_name ?? null,
    status,
  };

  const gateCreate = method === "POST" && /^door-codes\/gate$/.test(path);
  const gateDeactivate = method === "POST" && /^door-codes\/gate\/([^/]+)\/deactivate$/.exec(path);
  const lockboxPut = method === "PUT" && /^door-codes\/lockbox\/([^/]+)$/.exec(path);
  const overrideMut = (method === "PUT" || method === "DELETE") && /^bookings\/([^/]+)\/door-code$/.exec(path);
  const auditRead = method === "GET" && /^door-codes\/audit$/.test(path);
  const roomCreate = method === "POST" && /^door-codes\/room$/.test(path);
  const roomDeactivate = method === "POST" && /^door-codes\/room\/([^/]+)\/deactivate$/.exec(path);
  const revealNow = method === "POST" && /^bookings\/([^/]+)\/door-code\/reveal-now$/.exec(path);

  if (!gateCreate && !gateDeactivate && !lockboxPut && !overrideMut && !auditRead && !roomCreate && !roomDeactivate && !revealNow) {
    return null;
  }

  if (status === 403) {
    const idMatch = roomDeactivate ?? revealNow ?? gateDeactivate ?? lockboxPut ?? overrideMut;
    const entityId = idMatch ? decodeURIComponent(idMatch[1]!) : roomCreate ? "room" : gateCreate ? "gate" : "audit";
    return {
      eventType: "door_code.access_denied",
      entityType: "door_code_rbac",
      entityId,
      payload: {
        ...actorMeta,
        method,
        path,
      },
    };
  }

  if (status < 200 || status >= 300) {
    return null;
  }

  if (gateCreate) {
    const rawCode = typeof body?.code === "string" ? body.code : null;
    const gateCodeObj = (responseData?.gateCode as Record<string, unknown> | undefined) ?? undefined;
    const gateId = typeof gateCodeObj?.id === "string" ? gateCodeObj.id : "unknown";
    return {
      eventType: "door_code.gate_create",
      entityType: "gate_code",
      entityId: gateId,
      payload: {
        ...actorMeta,
        codeMasked: maskDoorCode(rawCode),
        codeLength: rawCode ? rawCode.replace(/\s+/g, "").length : null,
        label: typeof body?.label === "string" ? body.label : null,
        validFrom: gateCodeObj?.validFrom ?? body?.validFrom ?? null,
        validUntil: gateCodeObj?.validUntil ?? body?.validUntil ?? null,
        releasedSchedules: typeof responseData?.releasedSchedules === "number" ? responseData.releasedSchedules : 0,
      },
    };
  }

  if (roomCreate) {
    const rawCode = typeof body?.code === "string" ? body.code : null;
    const rc = (responseData?.roomCode as Record<string, unknown> | undefined) ?? undefined;
    return {
      eventType: "door_code.room_code_create",
      entityType: "room_code",
      entityId: typeof rc?.id === "string" ? rc.id : "unknown",
      payload: {
        ...actorMeta,
        roomId: typeof body?.roomId === "string" ? body.roomId : null,
        codeMasked: maskDoorCode(rawCode),
        codeLength: rawCode ? rawCode.replace(/\s+/g, "").length : null,
        validFrom: rc?.validFrom ?? body?.validFrom ?? null,
        validUntil: rc?.validUntil ?? body?.validUntil ?? null,
      },
    };
  }

  if (roomDeactivate) {
    return { eventType: "door_code.room_code_deactivate", entityType: "room_code", entityId: decodeURIComponent(roomDeactivate[1]!), payload: { ...actorMeta } };
  }

  if (revealNow) {
    return {
      eventType: "door_code.reveal_now",
      entityType: "booking_door_code",
      entityId: decodeURIComponent(revealNow[1]!),
      payload: { ...actorMeta, parts: typeof body?.parts === "string" ? body.parts : "both" },
    };
  }

  if (gateDeactivate) {
    return {
      eventType: "door_code.gate_deactivate",
      entityType: "gate_code",
      entityId: decodeURIComponent(gateDeactivate[1]!),
      payload: { ...actorMeta },
    };
  }

  if (lockboxPut) {
    const rawCode = typeof body?.code === "string" ? body.code : null;
    return {
      eventType: "door_code.lockbox_upsert",
      entityType: "room_lockbox",
      entityId: decodeURIComponent(lockboxPut[1]!),
      payload: {
        ...actorMeta,
        codeMasked: maskDoorCode(rawCode),
        codeLength: rawCode ? rawCode.replace(/\s+/g, "").length : null,
        releasedSchedules: typeof responseData?.releasedSchedules === "number" ? responseData.releasedSchedules : 0,
      },
    };
  }

  if (overrideMut) {
    const bookingId = decodeURIComponent(overrideMut[1]!);
    if (method === "PUT") {
      const rawCode = typeof body?.gateCode === "string" ? body.gateCode : null;
      const rawRoom = typeof body?.roomCode === "string" ? body.roomCode : null;
      return {
        eventType: "door_code.override_upsert",
        entityType: "booking_door_code",
        entityId: bookingId,
        payload: {
          ...actorMeta,
          codeMasked: maskDoorCode(rawCode),
          codeLength: rawCode ? rawCode.replace(/\s+/g, "").length : null,
          roomCodeMasked: maskDoorCode(rawRoom),
          gateRevealAt: typeof body?.gateRevealAt === "string" || body?.gateRevealAt === null ? body.gateRevealAt : undefined,
          roomRevealAt: typeof body?.roomRevealAt === "string" || body?.roomRevealAt === null ? body.roomRevealAt : undefined,
          note: typeof body?.note === "string" ? body.note : null,
          releasedSchedules: typeof responseData?.releasedSchedules === "number" ? responseData.releasedSchedules : 0,
        },
      };
    }
    return {
      eventType: "door_code.override_delete",
      entityType: "booking_door_code",
      entityId: bookingId,
      payload: { ...actorMeta },
    };
  }

  return null;
}

/** CI-2: ISO instant → value for <input type="datetime-local"> in VN time (UTC+7). */
export function isoToVnLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16);
}

/** CI-2: <input type="datetime-local"> value (VN time) → ISO instant, rounded down to 5 minutes. */
export function vnLocalInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}:00+07:00`);
  if (!Number.isFinite(ms)) return null;
  return new Date(Math.floor(ms / 300_000) * 300_000).toISOString();
}

/** CI-2: "14:00 T5 10/12" in VN time. */
export function formatVnRevealTime(iso: string): string {
  const d = new Date(Date.parse(iso) + 7 * 3_600_000);
  const dow = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d.getUTCDay()];
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ${dow} ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`;
}
