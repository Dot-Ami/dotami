import { NextResponse } from "next/server";

import { isBuilt, quality } from "@/lib/money/queries";
import { coverage, hasOffices } from "@/lib/roles/queries";
import { HOLDING_OFFICE, SAME_NAME } from "@/lib/roles/rules";

/**
 * Answers built from real government records carry their own label, so they can't be mistaken for
 * the worked example's invented data (lib/api/envelope.ts), or a pattern for a finding.
 */
const NOTICE = "Real government records, processed by an unofficial prototype. A pattern is a question for a department, never proof that anyone did wrong. We try to leave private people out, but some names get through, and a firm can carry its owner's name.";
const LICENCE = "Contains information licensed under the Open Government Licence - Alberta and the Open Government Licence - Canada.";

export function records(data: unknown, status = 200) {
  if (!isBuilt()) return NextResponse.json({ error: "The public records aren't on this computer yet. Run: npm run data" }, { status: 503 });
  if (data === null) return NextResponse.json({ error: "Not found", notice: NOTICE }, { status: 404 });
  return NextResponse.json({ realRecords: true, builtOn: quality()?.builtOn ?? null, notice: NOTICE, licence: LICENCE, data }, { status });
}

/** Answers about who holds a public office. Never cached: the address holds the name someone typed. */
export function officeRecords(data: unknown) {
  if (!hasOffices()) return NextResponse.json({ error: "The list of public offices isn't on this computer yet. Run: npm run data" }, { status: 503 });
  const { covers, leavesOut } = coverage(); // each office carries its own source and licence
  return NextResponse.json({ realRecords: true, notice: `${HOLDING_OFFICE} ${SAME_NAME}`, covers, leavesOut, data }, { headers: { "cache-control": "no-store" } });
}
