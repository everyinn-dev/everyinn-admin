/**
 * PTN-P: a tiny D1-shaped adapter over node:sqlite (in memory) with the real admin-db migrations applied, so the
 * login-security SQL (upserts, RETURNING, CHECKs, batches) runs for real in node:test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const MIGRATIONS_DIR = new URL("../../db/admin-db/", import.meta.url);

export function migratedAdminDb() {
  const raw = new DatabaseSync(":memory:");
  for (const f of readdirSync(MIGRATIONS_DIR).filter((n) => n.endsWith(".sql")).sort()) {
    raw.exec(readFileSync(new URL(f, MIGRATIONS_DIR), "utf8"));
  }
  return { raw, db: d1(raw) };
}

const norm = (v) => (v === undefined ? null : v);

export function d1(raw) {
  const stmt = (sql, params = []) => ({
    bind: (...values) => stmt(sql, values),
    first: async () => raw.prepare(sql).get(...params.map(norm)) ?? null,
    all: async () => ({ results: raw.prepare(sql).all(...params.map(norm)) }),
    run: async () => {
      raw.prepare(sql).run(...params.map(norm));
      return { success: true };
    },
    exec: () => raw.prepare(sql).run(...params.map(norm)),
  });
  return {
    prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      raw.exec("BEGIN");
      try {
        for (const s of stmts) s.exec();
        raw.exec("COMMIT");
      } catch (err) {
        raw.exec("ROLLBACK");
        throw err;
      }
      return stmts.map(() => ({ success: true }));
    },
  };
}
