import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createSession, SESSION_COOKIE_NAME, SESSION_DURATION_DAYS, verifyPassword } from "@/lib/auth";
import { logEvent } from "@/lib/audit";
import { isAiNavEnabled, isHousekeepingEnabled, isPartnerPortalEnabled, isRoomPricingEnabled } from "@/lib/features";
import { homePathFor, isRole, type Role } from "@/lib/rbac";
import { getSecretKey } from "@/lib/jwt";
import { attemptLogin, clientIpOf, readSessionEpoch } from "@/lib/partnerSecurity";
import { LOGIN_RATE_LIMITED, loginAllowed, loginLimiter } from "@/lib/loginRateLimit";

const PORTAL_ROLES: readonly Role[] = ["partner", "housekeeping"];

export async function POST(req: NextRequest) {
  try {
    const { phone, password } = ((await req.json().catch(() => null)) ?? {}) as { phone?: unknown; password?: unknown };

    if (typeof phone !== "string" || typeof password !== "string" || !phone.trim() || !password) {
      return NextResponse.json(
        { error: "Vui lòng nhập số điện thoại và mật khẩu." },
        { status: 400 }
      );
    }

    // burst guard per IP (LOGIN_RL 10 / 60 s) before any bcrypt / DB work
    if (!(await loginAllowed(await loginLimiter(), clientIpOf(req.headers)))) {
      return NextResponse.json(LOGIN_RATE_LIMITED, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
    }

    const db = await getDb();
    // PTN-P: per-login lockout (10 failures / hour), one generic error, bcrypt runs even for an unknown login,
    // every attempt logged in partner_auth_events (hashes only, never the raw phone / IP)
    const attempt = await attemptLogin({
      db,
      login: phone,
      password,
      ip: clientIpOf(req.headers),
      ua: req.headers.get("user-agent"),
      pepper: getSecretKey(),
      verify: verifyPassword,
    });
    if (!attempt.ok) {
      return NextResponse.json({ error: attempt.error, code: attempt.code }, { status: attempt.status, headers: { "Cache-Control": "no-store" } });
    }
    const staffUser = attempt.staff;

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

    // PTN-P: portal accounts (partner, housekeeping) carry session_epoch in the JWT; their routes compare it with the row
    const epoch = PORTAL_ROLES.includes(role) ? await readSessionEpoch(db, staffUser.id) : undefined;
    const sessionToken = await createSession(
      db,
      {
        id: staffUser.id,
        phone: staffUser.phone,
        full_name: staffUser.full_name,
        role,
      },
      epoch
    );
    await logEvent(db, "STAFF_LOGIN", "staff", String(staffUser.id), { role }, staffUser.id); // never the raw phone

    const expiresAt = Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000;
    const aiNavEnabled = await isAiNavEnabled();
    const roomPricingEnabled = await isRoomPricingEnabled(); // RP-3
    const housekeepingEnabled = await isHousekeepingEnabled(); // HK-1: staff UI (drawer housekeeper card)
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
        housekeepingEnabled,
      },
      features: {
        aiNavEnabled,
        roomPricingEnabled,
        housekeepingEnabled,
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
