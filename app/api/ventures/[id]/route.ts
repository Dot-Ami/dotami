import { NextResponse } from "next/server";

import { logRouteError } from "@/lib/api/log-error";
import { pageOnly, readBody, throttle } from "@/lib/api/route";
import { updateVenture, type VentureUpdate } from "@/lib/db/ventures";
import { prisma } from "@/lib/prisma";
import { DeleteInputError } from "@/lib/privacy/delete";
import { IdeaNotFoundError, deleteIdea } from "@/lib/privacy/delete-idea";
import { VENTURE_STAGES, type VentureStage } from "@/lib/scenarios/types";
import { databaseFilePath } from "@/lib/settings/today";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOTES_MAX = 20_000;
const NAME_MAX = 80;
const RATE_LIMIT = { limit: 120, windowMs: 60_000 };
const MAX_BODY_BYTES = 96 * 1024;
// Deleting is rare and slow (the wipe rebuilds the file); a handful a minute is plenty, as for Delete on /your-data.
const DELETE_RATE_LIMIT = { limit: 10, windowMs: 60_000 };
// The body is a count per table the idea owns: a few hundred bytes. 4 KB leaves room and no more.
const DELETE_MAX_BODY_BYTES = 4 * 1024;
const DELETE_PAGE_ONLY_MESSAGE =
  "Only DotAmi's own window can delete an idea. An agent or another program can't, and nothing was deleted.";

/** PATCH { stage?, notes?, name? } — the three things the ideas page edits. Everything else is the map's. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const limited = throttle("venture-patch", request, RATE_LIMIT);
  if (limited) return limited;

  const read = await readBody(request, MAX_BODY_BYTES);
  if ("refusal" in read) return read.refusal;
  const body = (read.body ?? {}) as { stage?: unknown; notes?: unknown; name?: unknown };
  const patch: VentureUpdate = {};

  if (body.stage !== undefined) {
    if (!(VENTURE_STAGES as readonly string[]).includes(body.stage as string)) {
      return NextResponse.json({ error: `stage must be one of ${VENTURE_STAGES.join(", ")}` }, { status: 400 });
    }
    patch.stage = body.stage as VentureStage;
  }
  if (body.notes !== undefined) {
    if (typeof body.notes !== "string" || body.notes.length > NOTES_MAX) {
      return NextResponse.json({ error: `notes must be a string of at most ${NOTES_MAX} characters` }, { status: 400 });
    }
    patch.notes = body.notes;
  }
  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length === 0 || name.length > NAME_MAX) {
      return NextResponse.json({ error: `name must be 1–${NAME_MAX} characters` }, { status: 400 });
    }
    patch.name = name;
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }

  try {
    const row = await updateVenture(prisma, id, patch);
    return NextResponse.json({ ok: true, id: row.id, updatedAt: row.updatedAt.toISOString() });
  } catch (error) {
    logRouteError("ventures PATCH", error);
    return NextResponse.json({ error: "Update failed — is the database up and the id real?" }, { status: 503 });
  }
}

/**
 * DELETE /api/ventures/<id>  { seen: { VentureLink: 2, ScenarioState: 1, … } }  deletes that one idea and what it
 * owns, wipes the file's free space, and answers with what went, what stayed and the idea's id on the map
 * (so the window can forget a map it still holds). `seen` is what the confirmation showed
 * (lib/privacy/delete-idea.ts `countIdeaHoldings`); a mismatch deletes nothing (409).
 *
 * Answers only to DotAmi's own page, like Delete on /your-data: whether an agent may ever delete is a later
 * decision, so it is the person's click and nothing else's (pageOnly). The page has already asked twice. Nothing
 * here goes in a URL or the log beyond the error's name and code.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Page-only first, so a refused caller never uses up the person's own allowance.
  const notFromApp = pageOnly(request, DELETE_PAGE_ONLY_MESSAGE);
  if (notFromApp) return notFromApp;
  const limited = throttle("venture-delete", request, DELETE_RATE_LIMIT);
  if (limited) return limited;

  const read = await readBody(request, DELETE_MAX_BODY_BYTES);
  if ("refusal" in read) return read.refusal;
  const body = (typeof read.body === "object" && read.body !== null ? read.body : {}) as { seen?: unknown };

  // The data file this server uses: the wipe-pending note sits beside it.
  const files = { dataFile: databaseFilePath(process.env.DATABASE_URL) };
  try {
    const result = await deleteIdea(prisma, id, { seen: body.seen }, files);
    if (result.status === "changed") {
      return NextResponse.json(
        {
          error: "Something changed in your data since you looked, so nothing was deleted. Check the counts again.",
          counts: result.counts,
        },
        { status: 409 },
      );
    }
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof IdeaNotFoundError) return NextResponse.json({ error: error.message }, { status: 404 });
    if (error instanceof DeleteInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    logRouteError("ventures DELETE", error);
    return NextResponse.json({ error: "The data file couldn't be reached, so nothing was deleted." }, { status: 503 });
  }
}
