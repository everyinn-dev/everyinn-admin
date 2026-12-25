export interface GuestTranslationLocale {
  code: string;
  label: string;
  short: string;
  campaignTitlePlaceholder: string;
  campaignLinePlaceholder: string;
  promoNamePlaceholder: string;
  promoDescPlaceholder: string;
}

export interface CampaignTranslationDraft {
  title: string;
  lines: string[];
}

export interface PromotionTranslationDraft {
  name: string;
  description: string;
}

/**
 * MKT-3a: Extensible international guest locales (Airbnb-style).
 * Vietnamese ('vi') is always the primary default language.
 * Add new locales ('ko', 'ja', 'zh', …) here without any DB schema or UI rewrite.
 */
export const GUEST_TRANSLATION_LOCALES: readonly GuestTranslationLocale[] = [
  {
    code: "en",
    label: "English",
    short: "EN",
    campaignTitlePlaceholder: "VD: Year-End Daily Stay Offer",
    campaignLinePlaceholder: "VD: 15% off daily room rates · Sun – Fri",
    promoNamePlaceholder: "VD: Stay 3+ Nights — Extra 100,000₫ Off",
    promoDescPlaceholder: "VD: Valid on daily stays (Check-in 15:00 – Check-out 12:00).",
  },
  // Ready for future international expansion (1 entry per language, zero DB migrations):
  // { code: "ko", label: "한국어 (Korean)", short: "KO", ... },
  // { code: "ja", label: "日本語 (Japanese)", short: "JA", ... },
];

export function initCampaignTranslationDrafts(
  existing?: Record<string, { title?: string; lines?: string[] }> | null,
): Record<string, CampaignTranslationDraft> {
  const out: Record<string, CampaignTranslationDraft> = {};
  for (const loc of GUEST_TRANSLATION_LOCALES) {
    const src = existing?.[loc.code];
    out[loc.code] = {
      title: src?.title ?? "",
      lines: src?.lines?.length ? [...src.lines] : [""],
    };
  }
  return out;
}

export function serializeCampaignTranslations(
  drafts: Record<string, CampaignTranslationDraft>,
  existing?: Record<string, { title?: string; lines?: string[] }> | null,
): Record<string, { title?: string; lines?: string[] }> {
  const out: Record<string, { title?: string; lines?: string[] }> = {};
  // Preserve any additional locales already stored in Core that are not yet shown as UI tabs
  const editedCodes = new Set(GUEST_TRANSLATION_LOCALES.map((l) => l.code));
  for (const [code, val] of Object.entries(existing ?? {})) {
    if (!editedCodes.has(code) && val && (val.title || (val.lines && val.lines.length > 0))) {
      out[code] = val;
    }
  }
  for (const loc of GUEST_TRANSLATION_LOCALES) {
    const d = drafts[loc.code];
    if (!d) continue;
    const title = d.title.replace(/\s+/g, " ").trim();
    const lines = d.lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (!title && lines.length === 0) continue;
    out[loc.code] = {
      ...(title ? { title } : {}),
      ...(lines.length > 0 ? { lines } : {}),
    };
  }
  return out;
}

export function initPromotionTranslationDrafts(
  existing?: Record<string, { name?: string; description?: string | null }> | null,
): Record<string, PromotionTranslationDraft> {
  const out: Record<string, PromotionTranslationDraft> = {};
  for (const loc of GUEST_TRANSLATION_LOCALES) {
    const src = existing?.[loc.code];
    out[loc.code] = {
      name: src?.name ?? "",
      description: src?.description ?? "",
    };
  }
  return out;
}

export function serializePromotionTranslations(
  drafts: Record<string, PromotionTranslationDraft>,
  existing?: Record<string, { name?: string; description?: string | null }> | null,
): Record<string, { name?: string; description?: string | null }> {
  const out: Record<string, { name?: string; description?: string | null }> = {};
  const editedCodes = new Set(GUEST_TRANSLATION_LOCALES.map((l) => l.code));
  for (const [code, val] of Object.entries(existing ?? {})) {
    if (!editedCodes.has(code) && val && (val.name || val.description)) {
      out[code] = val;
    }
  }
  for (const loc of GUEST_TRANSLATION_LOCALES) {
    const d = drafts[loc.code];
    if (!d) continue;
    const name = d.name.trim();
    const description = d.description.trim();
    if (!name && !description) continue;
    out[loc.code] = {
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
    };
  }
  return out;
}
