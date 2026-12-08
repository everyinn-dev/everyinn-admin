import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createSession, SESSION_COOKIE_NAME, SESSION_DURATION_DAYS, verifyPassword } from "@/lib/auth";
import { logEvent } from "@/lib/audit";
import { isAiNavEnabled, isHousekeepingEnabled, isPartnerPortalEnabled, isRoomPricingEnabled } from "@/lib/features";
import { homePathFor, isRole, type Role } from "@/lib/rbac";
import { normalizeVnPhone } from "@/lib/partnerPhone";

export async function POST(req: NextRequest) {
  try {
    const { phone, password } = (await req.json()) as { phone?: string; password?: string };

    if (!phone || !password) {
      return NextResponse.json(
        { error: "Vui lòng nhập số điện thoại và mật khẩu." },
        { status: 400 }
      );
    }

    const db = await getDb();
    // login id: a phone, or a login name (partner accounts) matched case-insensitively
    const trimmed = phone.trim();
    const cleanPhone = /[a-z]/i.test(trimmed) ? trimmed.toLowerCase() : trimmed;

    type StaffLoginRow = { id: number; phone: string; password_hash: string; full_name: string; role: string };
    const findByLogin = (login: string) =>
      db.prepare("SELECT * FROM staff WHERE phone = ? AND is_active = 1 LIMIT 1").bind(login).first<StaffLoginRow>();

    // PTN-L: partners log in with their phone — "+84 90…" / "8490…" / "90…" also find the stored "090…" row
    let staffUser = await findByLogin(cleanPhone);
    const normalized = /[a-z]/i.test(cleanPhone) ? null : normalizeVnPhone(cleanPhone);
    if (!staffUser && normalized && normalized !== cleanPhone) staffUser = await findByLogin(normalized);

    if (!staffUser) {
      return NextResponse.json(
        { error: "Số điện thoại hoặc mật khẩu không chính xác." },
        { status: 401 }
      );
    }

    const isValid = await verifyPassword(password, staffUser.password_hash);
    if (!isValid) {
      return NextResponse.json(
        { error: "Số điện thoại hoặc mật khẩu không chính xác." },
        { status: 401 }
      );
    }

    // PTN-1: an account whose role this app does not know cannot log in (default-deny)
    if (!isRole(staffUser.role)) {
      return NextResponse.json({ error: "Tài khoản chưa được cấp quyền sử dụng." }, { status: 403 });
    }
    const role: Role = staffUser.role;
    if (role === "partner" && !(await isPartnerPortalEnabled())) {
      return NextResponse.json({ error: "Cổng đối tác chưa được mở. Vui lòng liên hệ Every Inn." }, { status: 403 });
    }
    if (role === "housekeeping" && !(await isHousekeepingEnabled())) {
      return NextResponse.json({ error: "Tài khoản housekeeping chưa được mở. Vui lòng liên hệ quản lý." }, { status: 403 });
    }

    const sessionToken = await createSession(db, {
      id: staffUser.id,
      phone: staffUser.phone,
      full_name: staffUser.full_name,
      role,
    });
    await logEvent(db, "STAFF_LOGIN", "staff", String(staffUser.id), { phone: cleanPhone }, staffUser.id);

    const expiresAt = Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000;
    const aiNavEnabled = await isAiNavEnabled();
    const roomPricingEnabled = await isRoomPricingEnabled(); // RP-3
    const response = NextResponse.json({
      success: true,
      staff: {
        id: staffUser.id,
        phone: staffUser.phone,
        fullName: staffUser.full_name,
        role,
        homePath: homePathFor(role),
        expiresAt,
        aiNavEnabled,
        roomPricingEnabled,
      },
      features: {
        aiNavEnabled,
        roomPricingEnabled,
      },
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: sessionToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_DURATION_DAYS * 24 * 60 * 60, // 1 day
      path: "/",
    });

    return response;
  } catch (error: any) {
    console.error("Login API error:", error);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi máy chủ. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
