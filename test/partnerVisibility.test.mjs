import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { forViewer, viewerEtag, coreIfNoneMatch } from "../src/lib/partnerVisibility.ts";

const row = { id: "EI-1", channel: "partner", partner: { partnerId: 4, name: "Manor", commission: 48000, guestTotal: 484000 } };

describe("REL-2612 partner sales visible to the quản lí only (BFF)", () => {
  it("manager keeps the attribution; receptionist gets partner = null, channel kept", () => {
    assert.deepEqual(forViewer(row, "manager"), row);
    const r = forViewer(row, "receptionist");
    assert.equal(r.partner, null);
    assert.equal(r.channel, "partner");
    assert.equal(row.partner.commission, 48000); // input not mutated
    assert.equal(forViewer(null, "receptionist"), null);
  });

  it("a redacted body has its own ETag; a 304 never crosses roles", () => {
    assert.equal(viewerEtag('"abc"', "manager"), '"abc"');
    assert.equal(viewerEtag('"abc"', "receptionist"), '"abc-r"');
    assert.equal(viewerEtag(null, "receptionist"), null);
    assert.equal(coreIfNoneMatch('"abc-r"', "receptionist"), '"abc"');
    assert.equal(coreIfNoneMatch('"abc"', "receptionist"), null); // the manager's cached copy → full 200
    assert.equal(coreIfNoneMatch('"abc-r"', "manager"), null);
    assert.equal(coreIfNoneMatch('"abc"', "manager"), '"abc"');
  });
});
