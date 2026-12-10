/**
 * PTN-P Admin: login lockout + equal-timing path, session_epoch (logout / lock), partner assertion (verified with the
 * spec algorithm written here, independent of the signer), phone-check removed. Runs the real admin-db migrations on
 * node:sqlite.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { migratedAdminDb } from "./helpers/sqliteD1.mjs";
import { FakeCore } from "./helpers/fakeCore.mjs";
import {
  DUMMY_BCRYPT_HASH,
  LOGIN_FAIL_LIMIT,
  LOGIN_FAIL_WINDOW_SECONDS,
  LOGIN_GENERIC_ERROR,
  attemptLogin,
  bumpSessionEpoch,
  checkFreshAccount,
  hashIdentifier,
  readSessionEpoch,
} from "../src/lib/partnerSecurity.ts";
import { PARTNER_ASSERTION_HEADER, setTestPartnerAssertionKey, signPartnerAssertion } from "../src/lib/partnerAssertion.ts";
import { bookingCore, CoreError, setTestFetcher } from "../src/lib/cores.ts";
import { homePathFor } from "../src/lib/rbac.ts";
import { buildUpsertStaffSql } from "../scripts/upsert-staff.mjs";

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const PEPPER = "test-jwt-secret-for-hashes";
const TEST_KEY = "test-partner-assertion-key-0123456789";
const PHONE = "0909000009";
const PASSWORD = "Partner!2026";

async function seeded() {
  const { raw, db } = migratedAdminDb();
  const hash = await bcrypt.hash(PASSWORD, 4);
  raw.prepare("INSERT INTO staff (phone, password_hash, full_name, role, is_active) VALUES (?, ?, ?, 'partner', 1)").run(PHONE, hash, "Đối tác Ánh");
  const id = raw.prepare("SELECT id FROM staff WHERE phone = ?").get(PHONE).id;
  return { raw, db, id };
}

/** verify spy: records every hash compared (the equal-timing path) */
function spyVerify() {
  const hashes = [];
  const verify = async (password, hash) => {
    hashes.push(hash);
    return bcrypt.compare(password, hash);
  };
  return { hashes, verify };
}

const login = (db, verify, over = {}) =>
  attemptLogin({ db, login: PHONE, password: PASSWORD, ip: "203.0.113.7", ua: "Mozilla/5.0 ".repeat(40), pepper: PEPPER, verify, nowSec: 1_800_000_000, ...over });

const events = (raw) => raw.prepare("SELECT event, staff_id, phone_hash, ip_hash, ua FROM partner_auth_events ORDER BY id").all();

// ── migration 0004 ────────────────────────────────────────────────────────────
test("admin-db 0004: session_epoch default 0, event CHECK, ua ≤ 120, counters table", async () => {
  const { raw, id } = await seeded();
  assert.equal(raw.prepare("SELECT session_epoch FROM staff WHERE id = ?").get(id).session_epoch, 0);
  assert.throws(() => raw.prepare("INSERT INTO partner_auth_events (event) VALUES ('assertion_issued')").run(), /CHECK/);
  assert.throws(() => raw.prepare("INSERT INTO partner_auth_events (event, ua) VALUES ('login_ok', ?)").run("x".repeat(121)), /CHECK/);
  raw.prepare("INSERT INTO login_counters (key_hash, window_start, count) VALUES ('k', 1, 1)").run();
  const plan = raw.prepare("EXPLAIN QUERY PLAN SELECT event FROM partner_auth_events WHERE staff_id = ? ORDER BY created_at DESC LIMIT 30").all(1);
  assert.match(plan.map((r) => r.detail).join(" "), /idx_partner_auth_events_staff/);
});

// ── login: generic error, equal timing, lockout ───────────────────────────────
test("login: unknown phone and wrong password give the same generic 401; bcrypt runs once either way", async () => {
  const { raw, db, id } = await seeded();
  const unknown = spyVerify();
  const r1 = await login(db, unknown.verify, { login: "0909111222" });
  assert.deepEqual(r1, { ok: false, status: 401, error: LOGIN_GENERIC_ERROR, code: "INVALID_CREDENTIALS" });
  assert.deepEqual(unknown.hashes, [DUMMY_BCRYPT_HASH], "unknown login still compares against the dummy hash");
  assert.equal(bcrypt.getRounds(DUMMY_BCRYPT_HASH), 10, "dummy hash costs what real hashes cost");

  const wrong = spyVerify();
  const r2 = await login(db, wrong.verify, { password: "nope" });
  assert.deepEqual(r2, r1, "same answer: nothing reveals whether the phone exists");
  assert.equal(wrong.hashes.length, 1);
  assert.notEqual(wrong.hashes[0], DUMMY_BCRYPT_HASH);

  const ok = await login(db, spyVerify().verify, { login: "+84 90 900 0009" });
  assert.equal(ok.ok, true);
  assert.equal(ok.staff.id, id);

  const ev = events(raw);
  assert.deepEqual(ev.map((e) => e.event), ["login_fail", "login_fail", "login_ok"]);
  assert.equal(ev[0].staff_id, null);
  assert.equal(ev[1].staff_id, id);
  assert.equal(ev[2].phone_hash, await hashIdentifier("login", PHONE, PEPPER), "+84 form counts on the normalized phone");
  for (const e of ev) {
    assert.equal(e.ua.length, 120);
    assert.match(e.phone_hash, /^[0-9a-f]{64}$/);
    assert.match(e.ip_hash, /^[0-9a-f]{64}$/);
  }
  const dump = JSON.stringify(raw.prepare("SELECT * FROM partner_auth_events").all()) + JSON.stringify(raw.prepare("SELECT * FROM login_counters").all());
  assert.doesNotMatch(dump, /0909000009|909000009|0909111222|203\.0\.113\.7/, "no raw phone or IP stored");
});

test("login: 10 failures / hour / phone → locked (429) even with the right password; window end unlocks", async () => {
  const { raw, db } = await seeded();
  const now = 1_800_000_000;
  for (let i = 1; i <= LOGIN_FAIL_LIMIT; i++) {
    const r = await login(db, spyVerify().verify, { password: `bad-${i}`, nowSec: now + i });
    assert.equal(r.status, 401);
  }
  const spy = spyVerify();
  const locked = await login(db, spy.verify, { nowSec: now + 60 });
  assert.equal(locked.ok, false);
  assert.equal(locked.status, 429);
  assert.equal(locked.code, "LOGIN_LOCKED");
  assert.deepEqual(spy.hashes, [DUMMY_BCRYPT_HASH], "a locked login still spends one bcrypt");
  // the counter is per login phone: another phone (existing or not) is not locked
  assert.equal((await login(db, spyVerify().verify, { login: "0909111222", nowSec: now + 61 })).status, 401);

  const ev = events(raw).map((e) => e.event);
  assert.equal(ev.filter((e) => e === "login_fail").length, LOGIN_FAIL_LIMIT - 1 + 1);
  assert.equal(ev.filter((e) => e === "login_locked").length, 2, "10th failure + the attempt while locked");

  const after = await login(db, spyVerify().verify, { nowSec: now + 1 + LOGIN_FAIL_WINDOW_SECONDS });
  assert.equal(after.ok, true, "a new window starts once the hour is over");
  const key = await hashIdentifier("login", PHONE, PEPPER);
  assert.equal(raw.prepare("SELECT count(*) AS n FROM login_counters WHERE key_hash = ?").get(key).n, 0, "success clears the counter");
});

test("login route: uses attemptLogin, generic errors, portal JWTs carry epoch, no raw phone in event_logs", () => {
  const route = code("app/api/auth/login/route.ts");
  assert.match(route, /attemptLogin\(/);
  assert.match(route, /readSessionEpoch\(db, staffUser\.id\)/);
  assert.doesNotMatch(route, /SELECT \*/);
  assert.doesNotMatch(route, /\{ phone: cleanPhone \}/);
});

// ── session_epoch: logout and lock ────────────────────────────────────────────
test("epoch: logout bumps session_epoch → the old JWT epoch is refused (SESSION_REVOKED); events logged", async () => {
  const { raw, db, id } = await seeded();
  const epoch = await readSessionEpoch(db, id);
  assert.equal(epoch, 0);
  assert.equal((await checkFreshAccount(db, id, epoch)).ok, true);
  assert.equal((await checkFreshAccount(db, id, undefined)).ok, true, "a JWT issued before PTN-P (no epoch) = 0");

  await bumpSessionEpoch(db, id, { logout: true, ipHash: "ab".repeat(32), ua: "UA" });
  assert.deepEqual(await checkFreshAccount(db, id, epoch), { ok: false, code: "SESSION_REVOKED" });
  assert.equal((await checkFreshAccount(db, id, epoch + 1)).ok, true, "a new login gets the new epoch");
  assert.deepEqual(events(raw).map((e) => [e.event, e.staff_id]), [["logout", id], ["epoch_bump", id]]);
});

test("epoch: locking (upsert-staff --inactive) or re-saving the account kills its JWTs", async () => {
  const { raw, db, id } = await seeded();
  const hash = await bcrypt.hash("x", 4);
  raw.exec(buildUpsertStaffSql({ phone: PHONE, passwordHash: hash, fullName: "Đối tác Ánh", role: "partner", isActive: false }));
  assert.deepEqual(await checkFreshAccount(db, id, 0), { ok: false, code: "ACCOUNT_DISABLED" });
  raw.exec(buildUpsertStaffSql({ phone: PHONE, passwordHash: hash, fullName: "Đối tác Ánh", role: "partner", isActive: true }));
  assert.equal(await readSessionEpoch(db, id), 2);
  assert.deepEqual(await checkFreshAccount(db, id, 0), { ok: false, code: "SESSION_REVOKED" }, "re-activated, but old JWTs stay dead");
  // a brand-new account starts at 0
  raw.exec(buildUpsertStaffSql({ phone: "0909000010", passwordHash: hash, fullName: "B", role: "partner" }));
  assert.equal(raw.prepare("SELECT session_epoch FROM staff WHERE phone = '0909000010'").get().session_epoch, 0);
});

test("epoch wiring: JWT carries epoch; fresh portal gate, /api/auth/me and logout routes use it", async () => {
  process.env.JWT_SECRET = "jwt-secret-for-tests";
  const { signStaffJwt, verifyStaffJwt } = await import("../src/lib/jwt.ts");
  const token = await signStaffJwt({ sub: 9, phone: PHONE, fullName: "P", role: "partner", epoch: 3 });
  assert.equal((await verifyStaffJwt(token)).epoch, 3);

  const auth = code("lib/auth.ts");
  assert.match(auth, /checkFreshAccount\(db, principal\.id, principal\.session_epoch\)/);
  assert.match(auth, /const fresh = await freshPrincipal\(opts\.db, principal\)/);
  assert.match(auth, /session_epoch: typeof payload\.epoch === "number"/);
  assert.match(code("app/api/auth/me/route.ts"), /freshPrincipal\(db, principal\)/);
  const logout = code("app/api/partner/logout/route.ts");
  assert.match(logout, /revokePortalSession\(/);
  assert.match(logout, /cookies\.delete\(SESSION_COOKIE_NAME\)/);
  assert.match(code("app/api/auth/logout/route.ts"), /revokePortalSession\(/);
  assert.match(code("components/partner/PartnerShell.tsx"), /fetch\("\/api\/partner\/logout", \{ method: "POST" \}\)/);
});

// ── partner assertion (spec PTN-P §1) ─────────────────────────────────────────
const b64urlDecode = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** The verifier exactly as the spec describes it (what Booking Core / agent-core implement). */
async function verifyAssertion(token, key, actorId, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const [, payload, sig] = parts;
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("HMAC", k, b64urlDecode(sig), enc.encode(`v1.${payload}`)))) return null;
  let claims;
  try {
    claims = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
  } catch {
    return null;
  }
  if (claims.aud !== "ei-core" || claims.v !== 1) return null;
  if (claims.exp < nowSec - 5 || claims.iat > nowSec + 30) return null;
  if (claims.pid !== Number(actorId)) return null;
  return claims;
}

test("assertion: format v1.<payload>.<sig>, base64url no padding, exp = iat + 120, UTF-8 name, verifies per spec", async () => {
  const now = 1_800_000_000;
  const signed = await signPartnerAssertion({ pid: 42, name: "Đối tác Ánh Dương", epoch: 3 }, TEST_KEY, now);
  assert.match(signed.token, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.equal(signed.exp - signed.iat, 120);
  const payloadJson = new TextDecoder().decode(b64urlDecode(signed.token.split(".")[1]));
  assert.equal(payloadJson, JSON.stringify({ v: 1, pid: 42, name: "Đối tác Ánh Dương", epoch: 3, iat: now, exp: now + 120, aud: "ei-core" }));

  const claims = await verifyAssertion(signed.token, TEST_KEY, "42", now + 60);
  assert.deepEqual(claims, { v: 1, pid: 42, name: "Đối tác Ánh Dương", epoch: 3, iat: now, exp: now + 120, aud: "ei-core" });
  assert.equal(await verifyAssertion(signed.token, "other-key", "42", now), null, "wrong key");
  assert.equal(await verifyAssertion(signed.token, TEST_KEY, "43", now), null, "pid ≠ x-ei-actor-id");
  assert.equal(await verifyAssertion(signed.token, TEST_KEY, "42", now + 126), null, "expired (beyond 5 s skew)");
  assert.equal(await verifyAssertion(signed.token, TEST_KEY, "42", now - 31), null, "issued in the future");
  const [, p, s] = signed.token.split(".");
  assert.equal(await verifyAssertion(`v2.${p}.${s}`, TEST_KEY, "42", now), null, "prefix");
  const forged = Buffer.from(payloadJson.replace('"pid":42', '"pid":43'), "utf8").toString("base64url");
  assert.equal(await verifyAssertion(`v1.${forged}.${s}`, TEST_KEY, "43", now), null, "tampered payload");
});

test("/api/partner/me: fresh partner gate, spec shape, fresh assertion, no full phone", () => {
  const route = code("app/api/partner/me/route.ts");
  assert.match(route, /guarded\("partner\.portal"/);
  for (const field of ["id:", "name:", "phoneLast4:", "sessionExpiresAt:", "assertion:", "assertionExpiresAt:"]) assert.ok(route.includes(field), field);
  assert.match(route, /signPartnerAssertion\(\{ pid: principal\.id, name: principal\.full_name, epoch: principal\.session_epoch \?\? 0 \}/);
  assert.doesNotMatch(route, /phone: principal\.phone/);
  assert.match(code("lib/partnerRoutes.ts"), /PORTAL_PERMISSIONS\.includes\(permission\)/, "partner.portal routes re-read the account");
});

test("Core calls as a partner carry a fresh assertion that verifies; staff calls carry none; no key → 503", async () => {
  const fake = new FakeCore("booking");
  fake.on("GET", "/internal/v1/reports/partner-commissions", () => ({ status: 200, body: { rows: [] } }));
  setTestFetcher(() => fake);
  try {
    setTestPartnerAssertionKey(TEST_KEY);
    await bookingCore.get("/internal/v1/reports/partner-commissions", { staff: { id: 42, role: "partner", full_name: "Đối tác Ánh", session_epoch: 2 } });
    const token = fake.calls[0].headers.get(PARTNER_ASSERTION_HEADER);
    const claims = await verifyAssertion(token, TEST_KEY, fake.calls[0].headers.get("x-ei-actor-id"));
    assert.equal(claims.pid, 42);
    assert.equal(claims.epoch, 2);
    assert.equal(claims.name, "Đối tác Ánh");

    await bookingCore.get("/internal/v1/reports/partner-commissions", { staff: { id: 7, role: "manager", full_name: "QL" } });
    assert.equal(fake.calls[1].headers.get(PARTNER_ASSERTION_HEADER), undefined);

    setTestPartnerAssertionKey(null);
    await assert.rejects(
      bookingCore.get("/internal/v1/reports/partner-commissions", { staff: { id: 42, role: "partner", full_name: "P" } }),
      (err) => err instanceof CoreError && err.status === 503 && err.code === "PARTNER_ASSERTION_UNAVAILABLE",
    );
    assert.equal(fake.calls.length, 2, "nothing sent without a key");
  } finally {
    setTestFetcher(null);
    setTestPartnerAssertionKey(undefined);
  }
});

// ── phone-check removed, portal = income only ─────────────────────────────────
test("phone-check is gone (route file removed → Next answers 404) and PARTNER_INTERNAL_SECRET is no longer read", async () => {
  assert.equal(existsSync(new URL("../src/app/api/partner/phone-check/route.ts", import.meta.url)), false);
  const phone = await import("../src/lib/partnerPhone.ts");
  assert.equal(phone.phoneCheck, undefined);
  const wrangler = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(wrangler, /PARTNER_INTERNAL_SECRET/);
  for (const f of ["app/api/partner/me/route.ts", "app/api/auth/login/route.ts", "lib/partnerRoutes.ts"]) assert.doesNotMatch(src(f), /PARTNER_INTERNAL_SECRET|x-ei-internal/);
});

test("partner portal = Thu nhập only: home, redirects, no 'Đặt phòng mới', no requests nav or poll", () => {
  assert.equal(homePathFor("partner"), "/partner/income");
  assert.match(src("app/partner/page.tsx"), /redirect\("\/partner\/income"\)/);
  assert.match(src("app/partner/requests/page.tsx"), /redirect\("\/partner\/income"\)/);
  const shell = code("components/partner/PartnerShell.tsx");
  assert.doesNotMatch(shell, /Đặt phòng mới/);
  assert.doesNotMatch(shell, /Yêu cầu & Đơn/);
  assert.doesNotMatch(shell, /\/api\/partner\/booking-requests/);
  assert.match(shell, /"\/partner\/income", label: "Thu nhập"/);
});
