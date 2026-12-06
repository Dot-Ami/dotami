import type { Prisma, PrismaClient } from "@prisma/client";

import { readWipePending, writeWipePending } from "@/desktop/wipe-pending.mjs";
import { logRouteError } from "@/lib/api/log-error";
import { valueFromStored } from "@/lib/settings/values";

import { readSeen, restoreNote, settleNote, wipeFreeSpace, type DeleteFiles, type TableCounts } from "./delete";
import { DELETE_MENU, type KeptLink } from "./inventory";
import { keptLinkKey, keptLinks } from "./kept-links";

/**
 * Deleting ONE idea by itself (S2.5.51 pull request 1; build list item 91 for ideas; the maintainer's
 * ruling of 2026-11-11 that a person can delete anything they want, from anywhere, whenever). Until
 * this, only "Your ideas" in the Delete menu on /your-data could delete an idea, and only every idea
 * at once (lib/privacy/delete.ts).
 *
 * It follows that Delete step for step, so the person gets the same promises:
 *
 *  - what the person was shown is checked first (`seen`, the counts the confirmation put up): if
 *    anything hanging off the idea changed since, nothing is deleted and the fresh counts come back;
 *  - the idea goes in ONE transaction. The schema's `onDelete: Cascade` takes what it owns (the five
 *    tables DELETE_MENU's "ideas" entry names in `alsoDeletes`) and `onDelete: SetNull` keeps what is
 *    the person's (its expense records, "not attached yet", and the sentence typed for it, among their
 *    statements). Today's rules; the maintainer's 2026-10-08 and 2026-10-11 decisions;
 *  - the idea's number is taken out of the one place that names an idea without a link the database
 *    follows: the Figure reminders setting (its switch and its "Not this time" answers), in the same
 *    transaction, so a failure part-way leaves everything as it was;
 *  - then the file's free space is wiped (VACUUM), or the deleted words stay in its bytes. A wipe that
 *    can't finish now is owed in the wipe-pending note beside the file, as in Delete.
 *
 * What it does NOT reach, and the confirmation says so: the safety copies in the backups folder are
 * whole copies of the file and still hold the idea (the Delete menu's own box deletes them), and a
 * window that still holds the idea's map in memory (components/shared/journey-provider.tsx
 * `forgetIdea`: a Save of it would bring the idea back, because ideas are keyed by the map's own id).
 */

/** The idea isn't in this data file (never was, or already deleted). The route answers 404. */
export class IdeaNotFoundError extends Error {
  constructor() {
    super("That idea isn't in this data file, so nothing was deleted.");
    this.name = "IdeaNotFoundError";
  }
}

/** Thrown inside the transaction to roll it back when the counts moved; never leaves this file. */
class CountsChanged extends Error {
  constructor(readonly counts: TableCounts) {
    super("counts changed");
  }
}

/** The "ideas" box of the Delete menu: what its single-idea delete has to agree with. */
const IDEAS_BOX = DELETE_MENU.find((e) => e.id === "ideas")!;

/**
 * For each table the database empties along with an idea, the rows that belong to ONE idea. A table
 * the menu names that is missing here (a new table that cascades from an idea) throws loudly when the
 * counts are first asked for, and tests/privacy-delete.spec.ts pins both lists, so it can't go
 * unreported while the menu says it goes.
 */
const OWNED_BY_IDEA: Record<string, (ventureId: string) => Record<string, unknown>> = {
  VentureLink: (id) => ({ OR: [{ fromId: id }, { toId: id }] }),
  ScenarioState: (id) => ({ ventureId: id }),
  StepProgress: (id) => ({ ventureId: id }),
  Figure: (id) => ({ ventureId: id }),
  WatchedBusiness: (id) => ({ ventureId: id }),
};

/** The links that keep their rows when an idea goes (an expense record's idea, the typed sentence's). */
const KEPT_LINKS: readonly KeptLink[] = keptLinks([IDEAS_BOX]);

type Counter = { count(args?: { where: Record<string, unknown> }): Promise<number> };

/** A table's client by its model name, as lib/privacy/delete.ts finds one. */
function counter(client: PrismaClient | Prisma.TransactionClient, model: string): Counter {
  const delegate = (client as unknown as Record<string, Counter | undefined>)[model.charAt(0).toLowerCase() + model.slice(1)];
  if (!delegate || typeof delegate.count !== "function") throw new Error(`The delete names "${model}", but the database client has no such table.`);
  return delegate;
}

/** The tables the single delete counts and the database takes along: the menu's, in the menu's order. */
function ownedModels(): string[] {
  for (const m of IDEAS_BOX.alsoDeletes) {
    if (!OWNED_BY_IDEA[m]) throw new Error(`The Delete menu says an idea takes "${m}" with it, but deleting one idea has no rule for it.`);
  }
  return [...IDEAS_BOX.alsoDeletes];
}

/**
 * What hangs off one idea, by the keys the page shows and sends back as `seen`: how many rows of each
 * table go with it (links at either end counted), then how many records would stay with their link
 * cleared ("Expense.ventureId", "PersonStatement.ventureId"). The confirmation says these numbers
 * and the delete checks them again.
 */
export async function countIdeaHoldings(client: PrismaClient | Prisma.TransactionClient, ventureId: string): Promise<TableCounts> {
  const out: TableCounts = {};
  for (const m of ownedModels()) out[m] = await counter(client, m).count({ where: OWNED_BY_IDEA[m](ventureId) });
  for (const k of KEPT_LINKS) out[keptLinkKey(k)] = await counter(client, k.model).count({ where: { [k.field]: ventureId } });
  return out;
}

/**
 * Takes the idea out of the Figure reminders setting: its switch (`ideaIds`) and its "Not this time"
 * answers (`dismissed`). True when something was removed. A setting nobody ever saved has no row and
 * gets none; one that doesn't name the idea is left alone, byte for byte.
 */
async function forgetInReminders(tx: Prisma.TransactionClient, ventureId: string): Promise<boolean> {
  const row = await tx.setting.findUnique({ where: { key: "figure-reminders" } });
  if (!row) return false;
  const value = valueFromStored("figure-reminders", row.value);
  const ideaIds = value.ideaIds.filter((id) => id !== ventureId);
  const dismissed = value.dismissed.filter((d) => d.ideaId !== ventureId);
  if (ideaIds.length === value.ideaIds.length && dismissed.length === value.dismissed.length) return false;
  await tx.setting.update({ where: { key: "figure-reminders" }, data: { value: JSON.stringify({ ...value, ideaIds, dismissed }) } });
  return true;
}

export type DeleteIdeaResult =
  | {
      /** Something hanging off the idea changed since the person looked: nothing was deleted. */
      status: "changed";
      counts: TableCounts;
    }
  | {
      status: "deleted";
      /**
       * The idea's own id on the map (`Venture.scenarioSeedKey`, null for an idea that never had one): a window
       * that still holds that map must forget it, or a Save of it brings the idea back.
       */
      scenarioSeedKey: string | null;
      /** Rows removed: the idea itself and each table that went with it. */
      deleted: TableCounts;
      /** Rows left of the idea, read back after the delete: all zero. Null when the read-back failed. */
      left: TableCounts | null;
      /**
       * Rows that stayed with their link cleared (the idea's expense records, the sentence typed for it): how many
       * lost the link, and how many rows the table holds afterwards (null when the read-back failed).
       */
      kept: Record<string, { unlinked: number; total: number | null }>;
      /** True when the idea's number was taken out of the Figure reminders setting. */
      remindersCleared: boolean;
      /** True once the file's free space is wiped; false means the rows are gone but their space isn't wiped yet. */
      wiped: boolean;
    };

/**
 * Deletes one idea and what it owns, as the file's comment says, and wipes the file.
 *
 * `seen` is what the person was shown (the keys of `countIdeaHoldings`); anything else is a
 * DeleteInputError. An idea that isn't there is an IdeaNotFoundError, checked first so a request for
 * an idea already gone is "not there", not "say what you saw". `files.dataFile` is where the wipe-pending
 * note goes; without one there is no note and the rest works as before.
 */
export async function deleteIdea(
  prisma: PrismaClient,
  ventureId: string,
  request: { seen: unknown },
  files: DeleteFiles = {},
): Promise<DeleteIdeaResult> {
  if (typeof ventureId !== "string" || ventureId.length === 0 || (await prisma.venture.count({ where: { id: ventureId } })) === 0) {
    throw new IdeaNotFoundError();
  }
  const models = ownedModels();
  const keys = [...models, ...KEPT_LINKS.map(keptLinkKey)];
  const seen = readSeen(request.seen, keys);

  // The note goes down before anything is deleted, so a wipe the computer cuts short from here on is
  // finished later. This delete owes no copies of its own: it owes what an earlier Delete still owed, kept as it was.
  const dataFile = files.dataFile ?? null;
  const previous = dataFile ? readWipePending(dataFile) : null;
  const since = previous?.since ?? new Date().toISOString();
  let noted = false;
  if (dataFile) {
    try {
      writeWipePending(dataFile, { backups: previous?.backups ?? [], receiptFolders: previous?.receiptFolders ?? [], since });
      noted = true;
    } catch (error) {
      logRouteError("ventures DELETE wipe note", error);
    }
  }

  let done: { before: TableCounts; scenarioSeedKey: string | null; remindersCleared: boolean };
  try {
    done = await prisma.$transaction(
      async (tx) => {
        const row = await tx.venture.findUnique({ where: { id: ventureId }, select: { scenarioSeedKey: true } });
        if (!row) throw new IdeaNotFoundError();
        const now = await countIdeaHoldings(tx, ventureId);
        if (keys.some((k) => now[k] !== seen[k])) throw new CountsChanged(now);
        // Deleting the row is all the idea's own tables need: the schema's cascade takes them, and its SetNull keeps the rest.
        await tx.venture.delete({ where: { id: ventureId } });
        const remindersCleared = await forgetInReminders(tx, ventureId);
        return { before: now, scenarioSeedKey: row.scenarioSeedKey, remindersCleared };
      },
      // A big file takes longer than Prisma's 5-second default; the person is waiting on this one.
      { timeout: 60_000, maxWait: 10_000 },
    );
  } catch (error) {
    // Nothing was deleted, so nothing new is owed.
    if (noted && dataFile) restoreNote(dataFile, previous);
    if (error instanceof CountsChanged) return { status: "changed", counts: error.counts };
    throw error;
  }

  const deleted: TableCounts = { Venture: 1, ...Object.fromEntries(models.map((m) => [m, done.before[m]])) };
  const wiped = await wipeFreeSpace(prisma);
  if (noted && dataFile) settleNote(dataFile, since, wiped, previous?.backups ?? [], previous?.receiptFolders ?? []);

  // The rows are gone by now. If reading the file back fails, say that, rather than throw into the
  // route's "nothing was deleted" answer, which would no longer be true.
  let left: TableCounts | null;
  const totals: Record<string, number | null> = {};
  try {
    left = { Venture: await prisma.venture.count({ where: { id: ventureId } }) };
    for (const m of models) left[m] = await counter(prisma, m).count({ where: OWNED_BY_IDEA[m](ventureId) });
    for (const k of KEPT_LINKS) totals[k.model] = await counter(prisma, k.model).count();
  } catch (error) {
    logRouteError("ventures DELETE read-back", error);
    left = null;
  }
  const kept: Record<string, { unlinked: number; total: number | null }> = {};
  for (const k of KEPT_LINKS) kept[k.model] = { unlinked: done.before[keptLinkKey(k)], total: left ? (totals[k.model] ?? null) : null };

  return { status: "deleted", scenarioSeedKey: done.scenarioSeedKey, deleted, left, kept, remindersCleared: done.remindersCleared, wiped };
}
