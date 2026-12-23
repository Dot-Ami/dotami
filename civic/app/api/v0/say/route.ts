import { NextResponse } from "next/server";

import { CHECKED_ON, ROUTES, availability, needsRecheck } from "@/lib/say/routes";
import { today } from "@/lib/today";

export function GET() {
  const now = today();
  return NextResponse.json({ today: now, checkedOn: CHECKED_ON, needsRecheck: needsRecheck(now), notice: "Not legal advice. Open the official page before relying on a rule.", data: ROUTES.map((r) => ({ ...r, availability: availability(r, now) })) });
}
