import { NextRequest, NextResponse } from "next/server";
import { getCurrentStaff } from "@/lib/auth";
import { bookingCore, coreErrorResponse } from "@/lib/cores";
import { roomRatesBody } from "@/lib/calendar";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** PUT /api/room-rates — RP-3 list price per room (or a whole class of one branch), manager only. */
export async function PUT(req: NextRequest) {
  try {
    const staff = await getCurrentStaff();
    if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (staff.role !== "manager") return NextResponse.json({ error: "Chỉ quản lý được đổi giá niêm yết." }, { status: 403 });
    const body = roomRatesBody((await req.json().catch(() => ({}))) as Record<string, unknown>);
    if (!body) return NextResponse.json({ error: "Chọn phòng và nhập giá hợp lệ." }, { status: 400 });
    const res = await bookingCore.put("/internal/v1/room-rates", { staff, body, maxAttempts: 2 }); // absolute prices: a retry after a timeout is a no-op
    return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
