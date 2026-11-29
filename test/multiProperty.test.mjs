import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classLabel, classMeta, isRoomClass, branchLabel, ROOM_CLASS_ORDER } from "../src/lib/roomClasses.ts";
import { lockboxRooms, ROOM_BY_ID, ROOM_CATALOG } from "../src/lib/doorCodeUtils.ts";

// MP-3: a third room class (premier, Every Inn Cầm Bá Thước) must never render as Haven / Signature.
describe("room class registry", () => {
  it("labels every class and falls back to a neutral label for unknown ones", () => {
    assert.deepEqual(ROOM_CLASS_ORDER, ["premier", "signature", "haven"]);
    assert.equal(classLabel("premier"), "Premier");
    assert.equal(classLabel("signature"), "Signature");
    assert.equal(classLabel("haven"), "Haven");
    assert.equal(classLabel("vip"), "Khác");
    assert.equal(classLabel(null), "Khác");
    assert.notEqual(classMeta("premier").badge, classMeta("haven").badge);
    assert.equal(isRoomClass("premier"), true);
    assert.equal(isRoomClass("vip"), false);
    assert.equal(branchLabel("prop-02"), "Cầm Bá Thước");
    assert.equal(branchLabel("prop-09"), "prop-09");
  });
});

describe("lockbox rows", () => {
  it("before go-live: only the 6 prop-01 rooms (agent-core lists nothing else)", () => {
    const rows = lockboxRooms([{ roomId: "haven-101", roomNumber: "101" }]);
    assert.deepEqual(rows.map((r) => r.id), ROOM_CATALOG.map((r) => r.id));
  });

  it("after go-live: Premier rooms reported by agent-core are appended with their labels", () => {
    const rows = lockboxRooms([
      { roomId: "sig-102", roomNumber: "102" },
      { roomId: "premier-pre00", roomNumber: "PRE00" },
      { roomId: "premier-pre03", roomNumber: "PRE03" },
    ]);
    assert.equal(rows.length, 8);
    assert.deepEqual(rows.slice(6).map((r) => [r.id, r.label, r.roomClass]), [
      ["premier-pre00", "Premier PRE00", "premier"],
      ["premier-pre03", "Premier PRE03", "premier"],
    ]);
    assert.equal(ROOM_BY_ID.get("premier-pre02")?.number, "PRE02");
  });
});
