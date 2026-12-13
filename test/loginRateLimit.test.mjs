import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loginAllowed, LOGIN_RATE_LIMITED } from "../src/lib/loginRateLimit.ts";

/** In-memory stand-in for the Workers Rate Limiting binding (fixed window). */
function fakeLimiter(limit) {
  const hits = new Map();
  return {
    keys: hits,
    async limit({ key }) {
      const n = (hits.get(key) ?? 0) + 1;
      hits.set(key, n);
      return { success: n <= limit };
    },
  };
}

test("LOGIN_RL: 10 attempts per IP per window, the 11th is refused; other IPs unaffected; key never holds a phone", async () => {
  const rl = fakeLimiter(10);
  for (let i = 0; i < 10; i++) assert.equal(await loginAllowed(rl, "203.0.113.7"), true);
  assert.equal(await loginAllowed(rl, "203.0.113.7"), false);
  assert.equal(await loginAllowed(rl, "198.51.100.1"), true);
  assert.deepEqual([...rl.keys.keys()].sort(), ["login:198.51.100.1", "login:203.0.113.7"]);
  assert.equal(LOGIN_RATE_LIMITED.code, "RATE_LIMITED");
});

test("LOGIN_RL fails open without the binding or when it errors (per-login lockout still applies)", async () => {
  assert.equal(await loginAllowed(undefined, "1.1.1.1"), true);
  assert.equal(await loginAllowed({ limit: async () => { throw new Error("down"); } }, "1.1.1.1"), true);
});

test("the login route checks LOGIN_RL before the DB, and both wrangler scopes bind it (prod 4301, UAT 4302)", () => {
  const route = readFileSync(new URL("../src/app/api/auth/login/route.ts", import.meta.url), "utf8");
  assert.ok(route.indexOf("loginAllowed(") > 0 && route.indexOf("loginAllowed(") < route.indexOf("getDb()"));
  assert.match(route, /status: 429/);
  const wr = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(wr, /"name": "LOGIN_RL", "namespace_id": "4301", "simple": \{ "limit": 10, "period": 60 \}/);
  assert.match(wr, /"name": "LOGIN_RL", "namespace_id": "4302", "simple": \{ "limit": 10, "period": 60 \}/);
});
