import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { destroySession, revokePortalSession, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (token) {
      const db = await getDb();
      await destroySession(db, token);
      // PTN-P: a partner / housekeeper JWT is revoked for real (session_epoch + 1); staff JWTs just lose the cookie
      await revokePortalSession(db, token, req.headers);
    }

    const response = NextResponse.json({ success: true });
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  } catch (error) {
    console.error("Logout API error:", error);
    const response = NextResponse.json({ success: true });
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }
}
