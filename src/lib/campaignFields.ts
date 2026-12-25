/** PC-3 / MKT-3a: the guest card fields, passed through when sent (Core validates lines & locale translations). */
export function campaignDisplayFields(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (Array.isArray(body.contentLines)) out.contentLines = body.contentLines.map((x) => String(x ?? ""));
  if (body.isPublic !== undefined) out.isPublic = Boolean(body.isPublic);
  if (body.sortOrder !== undefined && body.sortOrder !== null && body.sortOrder !== "") out.sortOrder = Number(body.sortOrder);
  if (body.translations !== undefined && body.translations !== null && typeof body.translations === "object" && !Array.isArray(body.translations)) {
    out.translations = body.translations;
  }
  return out;
}
