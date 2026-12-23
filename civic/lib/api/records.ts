import { NextResponse } from "next/server";

import { isBuilt, quality } from "@/lib/money/queries";

/**
 * Answers built from real government records carry their own label, so they can't be mistaken for
 * the worked example's invented data (lib/api/envelope.ts), or a pattern for a finding.
 */
const NOTICE = "Real government records, processed by an unofficial prototype. A pattern is a question for a department, never proof that anyone did wrong. Private people are never named.";
const LICENCE = "Contains information licensed under the Open Government Licence - Alberta and the Open Government Licence - Canada.";

export function records(data: unknown, status = 200) {
  if (!isBuilt()) return NextResponse.json({ error: "The public records aren't on this computer yet. Run: npm run data" }, { status: 503 });
  if (data === null) return NextResponse.json({ error: "Not found", notice: NOTICE }, { status: 404 });
  return NextResponse.json({ realRecords: true, builtOn: quality()?.builtOn ?? null, notice: NOTICE, licence: LICENCE, data }, { status });
}
