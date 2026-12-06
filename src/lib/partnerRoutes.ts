/**
 * PTN-2 route plumbing for `/api/partner/**` and `/api/partner-requests/**`: permission gate (rbac.ts), input
 * errors → 400, Core errors → their status, ETag pass-through for polled lists. Keeps every route file a few lines.
 */
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { bookingCore, coreErrorResponse, type CoreResponse } from "@/lib/cores";
import { getDb } from "@/lib/db";
import { BffInputError, REQUEST_ID_RE } from "@/lib/partnerBff";
import { PORTAL_PERMISSIONS, type Permission } from "@/lib/rbac";
import type { Staff } from "@/types";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Portal routes (partner, housekeeper) re-read the account (fresh) so a locked account is out at once; staff routes trust the JWT. */
export async function guarded(permission: Permission, run: (principal: Staff) => Promise<Response>): Promise<Response> {
  try {
    const fresh = PORTAL_PERMISSIONS.includes(permission);
    const gate = await requirePermission(permission, fresh ? { db: await getDb(), fresh } : {});
    if (!gate.ok) return gate.response;
    return await run(gate.principal);
  } catch (err) {
    if (err instanceof BffInputError) return NextResponse.json({ error: err.message, code: "VALIDATION_FAILED" }, { status: 400 });
    return coreErrorResponse(err);
  }
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    throw new BffInputError("Dữ liệu gửi lên không hợp lệ.");
  }
}

export function requestIdOf(raw: string | undefined): string {
  const id = String(raw ?? "").trim();
  if (!REQUEST_ID_RE.test(id)) throw new BffInputError("Mã yêu cầu không hợp lệ.");
  return id;
}

/** JSON (or 304) with the Core's ETag, never cached by the browser beyond revalidation. */
export function relay<T>(res: CoreResponse<T>, status = 200): Response {
  const headers: Record<string, string> = { ...NO_STORE };
  if (res.etag) headers.ETag = res.etag;
  if (res.status === 304) return new Response(null, { status: 304, headers });
  return NextResponse.json(res.data, { status, headers });
}

export const coreGet = <T>(path: string, principal: Staff, query?: Record<string, string | undefined>, ifNoneMatch?: string | null) =>
  bookingCore.get<T>(path, { staff: principal, query, ifNoneMatch, maxAttempts: 2 });
