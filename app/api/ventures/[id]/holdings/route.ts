import { NextResponse } from "next/server";

import { failure, throttle } from "@/lib/api/route";
import { prisma } from "@/lib/prisma";
import { countIdeaHoldings } from "@/lib/privacy/delete-idea";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT = { limit: 120, windowMs: 60_000 };

/**
 * GET /api/ventures/<id>/holdings — the idea's name and what hangs off it: how many rows of each table go with it
 * and how many records would stay with their link cleared (lib/privacy/delete-idea.ts `countIdeaHoldings`). Counts
 * only, no words of the person's beyond the name the Ideas page already lists. The confirmation before a delete
 * shows these numbers, and the delete (`DELETE /api/ventures/<id>`) checks them again.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = throttle("venture-holdings", request, RATE_LIMIT);
  if (limited) return limited;
  const { id } = await params;
  try {
    const venture = await prisma.venture.findUnique({ where: { id }, select: { name: true } });
    if (!venture) return NextResponse.json({ error: "That idea isn't in this data file." }, { status: 404 });
    return NextResponse.json({ name: venture.name, holdings: await countIdeaHoldings(prisma, id) });
  } catch (error) {
    return failure("ventures holdings GET", error, []);
  }
}
