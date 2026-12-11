/**
 * Browser client for /api/agent/* (BFF proxy → everyinn-agent-core AdminApi).
 * Shapes follow contracts/agent-core.openapi.json (synced from everyinn-agent-core).
 */
import { apiFetch } from "./apiClient";

export class AgentApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export interface AgentResult<T> {
  status: number;
  data: T | null;
  etag: string | null;
}

export async function agentApi<T>(path: string, init: { method?: string; body?: unknown; etag?: string | null } = {}): Promise<AgentResult<T>> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.etag) headers["if-none-match"] = init.etag;
  const res = await apiFetch(`/api/agent/${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 304) return { status: 304, data: null, etag: init.etag ?? null };
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (json as { error?: string } | null)?.error ?? `Lỗi ${res.status}`;
    throw new AgentApiError(typeof msg === "string" ? msg : "Lỗi hệ thống", res.status, (json as { code?: string } | null)?.code);
  }
  return { status: res.status, data: json as T, etag: res.headers.get("etag") };
}

// ── Door-code Vault & Audit DTOs ─────────────────────────────────────────────────────────────
export interface DoorCodeGateItem {
  id: string;
  /** CI-2: the branch whose gate this is */
  propertyId?: "prop-01" | "prop-02";
  code: string;
  label: string | null;
  validFrom: string;
  validUntil: string | null;
  state: "current" | "scheduled" | "expired" | "inactive";
  source: string;
  createdAt?: string;
}

export interface DoorCodeLockboxItem {
  roomId: string;
  propertyId?: string;
  roomNumber: string;
  code: string | null;
  updatedAt: string | null;
  source?: string | null;
}

/** CI-2: a room's code for a period (the lockbox row stays the room's permanent default). */
export interface DoorCodeRoomItem {
  id: string;
  roomId: string;
  roomNumber: string;
  code: string;
  label: string | null;
  validFrom: string;
  validUntil: string | null;
  state: "current" | "scheduled" | "expired" | "inactive";
  source: string;
  createdAt?: string;
}

export interface DoorCodesVaultResponse {
  gateCodes: DoorCodeGateItem[];
  lockboxes: DoorCodeLockboxItem[];
  roomCodes?: DoorCodeRoomItem[];
}

export interface DoorCodeResolvedMeta {
  gate: { source: "override" } | { source: "vault"; gateCodeId: string } | null;
  /** CI-2: where the room code comes from (booking's own / period code / room's permanent lockbox) */
  room?: { source: "override" } | { source: "range"; roomCodeId: string } | { source: "default" } | null;
  lockbox: boolean;
  missing: Array<"gate" | "lockbox">;
}

export interface BookingDoorCodeResult {
  bookingId: string;
  resolved: DoorCodeResolvedMeta;
  gateCode: string | null;
  lockboxCode: string | null;
  overrideNote?: string | null;
  gateMeta?: {
    id: string;
    label: string | null;
    validFrom: string;
    validUntil: string | null;
  } | null;
  /** CI-2 */
  roomMeta?: { id: string; label: string | null; validFrom: string; validUntil: string | null } | null;
  gateRevealAt?: string | null;
  roomRevealAt?: string | null;
  overrideVersion?: number;
  reveal?: {
    gateVisibleFrom: string;
    roomVisibleFrom: string;
    visibleUntil: string;
    gateCustom: boolean;
    roomCustom: boolean;
    gateVisibleNow: boolean;
    roomVisibleNow: boolean;
    defaults: { gateMinutesBefore: number; roomMinutesBefore: number };
  };
}

/** CI-2: POST bookings/:id/checkin-link */
export interface BookingCheckinLinkResult {
  ok: true;
  bookingId: string;
  url: string;
  path: string;
  created: boolean;
  message: string;
  missing: Array<"gate" | "lockbox">;
}

export type DoorCodeAuditAction =
  | "gate_create"
  | "gate_deactivate"
  | "gate_auto_close"
  | "lockbox_upsert"
  | "override_upsert"
  | "override_delete"
  | "room_code_create"
  | "room_code_deactivate"
  | "reveal_set"
  | "reveal_now"
  | "checkin_request"
  | "checkin_reveal";

export type DoorCodeAuditTargetType = "gate" | "lockbox" | "booking_override" | "booking" | "room_code" | "checkin_request";

export interface DoorCodeAuditItem {
  id: number;
  action: DoorCodeAuditAction;
  targetType: DoorCodeAuditTargetType;
  targetId: string;
  source: "admin_ui" | "telegram" | "system" | "guest_lookup" | "checkin_page" | string;
  actorId: number | null;
  actorRole: string | null;
  actorName: string | null;
  codeMasked: string | null;
  codeLength: number | null;
  details: Record<string, unknown>;
  requestId: string | null;
  createdAt: string;
}

// ── AI Receptionist & Inbox DTOs (subset of the AdminApi contract) ──────────────────────────
export type ConversationMode = "AI_ACTIVE" | "PENDING_PAYMENT_CONFIRM" | "PENDING_OWNER" | "HUMAN_TAKEOVER";

export interface AgentConversation {
  id: string;
  channel: "sandbox" | "facebook" | "instagram";
  senderName: string;
  senderHandle: string | null;
  phone: string | null;
  loyaltyTier: string | null;
  mode: ConversationMode;
  takeover: { staffId: number; staffName: string | null; until: string } | null;
  activeHoldId: string | null;
  activeBookingId: string | null;
  unreadCount: number;
  pendingCount: number;
  lastMessagePreview: string | null;
  lastMessageAt: string;
  version: number;
}

export interface AgentMessage {
  id: string;
  senderType: "guest" | "ai" | "staff" | "system";
  staff: { id: number; name: string | null } | null;
  status: "received" | "draft_pending_approval" | "sending" | "sent" | "failed" | "rejected";
  text: string;
  attachments: AgentAttachment[];
  aiRunId: string | null;
  deletedAt?: string | null;
  createdAt: string;
}

export interface AgentCard {
  title: string;
  subtitle?: string;
  imageUrl?: string;
  url?: string;
  buttons?: Array<{ type: "web_url"; title: string; url: string } | { type: "postback"; title: string; payload: string }>;
}

export type AgentAttachment =
  | { type: "image"; url: string; caption?: string }
  | { type: "video"; url: string }
  | { type: "cards"; cards: AgentCard[] }
  | { type: "quick_replies"; options: string[] };

export interface AgentEscalation {
  id: string;
  conversationId: string | null;
  type: "CONFIRM_HOLD_PAYMENT" | "REQUEST_DOOR_CODE" | "PRICE_NEGOTIATION" | "FACILITY_ISSUE" | "GENERAL_HELP" | "CHECKIN_REMINDER";
  severity: "normal" | "high" | "critical";
  holdId: string | null;
  bookingId: string | null;
  roomId: string | null;
  summary: string;
  details: Record<string, unknown>;
  status: string;
  createdAt: string;
}

export interface AgentRun {
  id: string;
  intent: string;
  route: string;
  ragChunks: string[];
  toolCalls: Array<{ name: string; args: Record<string, unknown>; ok: boolean; summary: string; ms: number }>;
  summary: string;
  modelId: string | null;
  tokensIn: number;
  tokensOut: number;
  neurons: number;
  latencyMs: number;
  createdAt: string;
}

export interface OpsRemindersConfig {
  enabled: boolean;
  dailyBriefTime: string;
  hkDailyTime: string;
  nightBeforeTime: string;
  nightBeforeEndHour: number;
  checkinLeadHours: number;
  hkLeadMinutes: number;
  enableM1: boolean;
  enableM2: boolean;
  enableM3: boolean;
  enableM4: boolean;
  enableM5: boolean;
}

export interface AgentSettings {
  botName: string;
  personaPrompt: string;
  modelId: string;
  supervisedMode: boolean;
  busyUntil: string | null;
  quietHours: { enabled: boolean; start: string; end: string; holdBufferMinutes: number };
  busy: { active: boolean; reason: "quiet_hours" | "manual" | null; until: string | null };
  busyAutoReplyTemplate: string;
  checkinMessageTemplate: string;
  hotline: string;
  maxDiscountPercent: number;
  defaultHoldMinutes: number;
  depositPercent: number;
  depositMinLeadDays: number;
  burstWaitSeconds: number;
  router?: { mode: "off" | "shadow" | "on"; model: string | null; minConfidence: number; understand?: "on" | "off"; writer?: "on" | "off"; thinking?: "auto" | "off" };
  takeoverMinutes: number;
  autoCheckinWindowHours: number;
  manualReminderLeadHours: number;
  dailyNeuronBudget: number;
  toolSwitches: Record<string, boolean>;
  telegramStaffMap: Record<string, { staffId: number; role: "manager" | "receptionist"; name: string }>;
  metaAccess: {
    mode: "allowlist" | "open";
    facebook: { names: string[]; ids: string[] };
    instagram: { usernames: string[]; ids: string[] };
  };
  opsReminders?: OpsRemindersConfig;
  version: number;
}

export const MODE_META: Record<ConversationMode, { label: string; cls: string }> = {
  AI_ACTIVE: { label: "🟢 AI đang trực", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  PENDING_PAYMENT_CONFIRM: { label: "🟡 Đợi xác nhận CK", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  PENDING_OWNER: { label: "🟡 Chờ sếp duyệt", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  HUMAN_TAKEOVER: { label: "🔴 Sếp đang trực", cls: "bg-rose-50 text-rose-800 border-rose-200" },
};

export const formatVnTime = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

export const formatVnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")} đ`;

export const ROOMS = [
  { id: "haven-101", label: "Haven 101" },
  { id: "sig-102", label: "Signature 102" },
  { id: "haven-201", label: "Haven 201" },
  { id: "sig-202", label: "Signature 202" },
  { id: "haven-301", label: "Haven 301" },
  { id: "sig-302", label: "Signature 302" },
];
