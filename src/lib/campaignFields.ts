/** PC-3: the guest card fields, passed through when sent (Core validates: ≤ 6 lines, ≤ 120 chars each). */
export function campaignDisplayFields(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (Array.isArray(body.contentLines)) out.contentLines = body.contentLines.map((x) => String(x ?? ""));
  if (body.isPublic !== undefined) out.isPublic = Boolean(body.isPublic);
  if (body.sortOrder !== undefined && body.sortOrder !== null && body.sortOrder !== "") out.sortOrder = Number(body.sortOrder);
  return out;
}
