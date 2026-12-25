import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GUEST_TRANSLATION_LOCALES,
  initCampaignTranslationDrafts,
  initPromotionTranslationDrafts,
  serializeCampaignTranslations,
  serializePromotionTranslations,
} from "../src/lib/guestLocales.ts";
import { campaignDisplayFields } from "../src/lib/campaignFields.ts";

describe("MKT-3a: Admin multi-language promotion & campaign authoring helpers", () => {
  it("initializes and serializes campaign translations while preserving unknown future locales (ko, ja)", () => {
    assert.ok(GUEST_TRANSLATION_LOCALES.some((l) => l.code === "en"));
    const existing = {
      en: { title: "Old Title", lines: ["Old line"] },
      ko: { title: "연박 할인", lines: ["3박 이상 추가 할인"] },
    };
    const drafts = initCampaignTranslationDrafts(existing);
    assert.equal(drafts.en.title, "Old Title");
    assert.deepEqual(drafts.en.lines, ["Old line"]);

    drafts.en = { title: "  Multi-Night Special  ", lines: ["  15% off daily room rates  ", "   "] };
    const serialized = serializeCampaignTranslations(drafts, existing);
    assert.deepEqual(serialized, {
      ko: { title: "연박 할인", lines: ["3박 이상 추가 할인"] },
      en: { title: "Multi-Night Special", lines: ["15% off daily room rates"] },
    });

    // Clearing EN drops empty EN while preserving KO
    drafts.en = { title: "  ", lines: [""] };
    assert.deepEqual(serializeCampaignTranslations(drafts, existing), {
      ko: { title: "연박 할인", lines: ["3박 이상 추가 할인"] },
    });
  });

  it("initializes and serializes promotion translations while preserving unknown future locales", () => {
    const existing = {
      ja: { name: "デイリー15%オフ", description: "15:00チェックイン" },
    };
    const drafts = initPromotionTranslationDrafts(existing);
    drafts.en = { name: " 15% Off Daily Stays ", description: " Check-in 15:00 – Check-out 12:00 " };
    assert.deepEqual(serializePromotionTranslations(drafts, existing), {
      ja: { name: "デイリー15%オフ", description: "15:00チェックイン" },
      en: { name: "15% Off Daily Stays", description: "Check-in 15:00 – Check-out 12:00" },
    });
  });

  it("campaignDisplayFields forwards translations objects cleanly", () => {
    const out = campaignDisplayFields({
      contentLines: ["Giảm 15%"],
      isPublic: true,
      sortOrder: "50",
      translations: { en: { title: "Deal", lines: ["15% off"] } },
    });
    assert.deepEqual(out, {
      contentLines: ["Giảm 15%"],
      isPublic: true,
      sortOrder: 50,
      translations: { en: { title: "Deal", lines: ["15% off"] } },
    });
  });
});
