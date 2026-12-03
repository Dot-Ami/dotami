import type { Prisma, PrismaClient } from "@prisma/client";

import type { DeleteFiles, TableCounts } from "./delete";

/**
 * STAGE ONE OF TWO (tests first). This is only what DotAmi's code can do for one idea today: delete
 * its row and let the schema's cascade take the rest. It does not check what the person saw, clear
 * the reminder setting, write the wipe-pending note or wipe the file, so the tests in
 * tests/privacy-delete.spec.ts ("deleting one idea by itself") fail on it for those reasons. The next
 * commit replaces it with the real function.
 */

export class IdeaNotFoundError extends Error {
  constructor() {
    super("That idea isn't in this data file, so nothing was deleted.");
    this.name = "IdeaNotFoundError";
  }
}

/** Counts of what hangs off one idea: its own tables, then the kept links ("Expense.ventureId"). */
export async function countIdeaHoldings(client: PrismaClient | Prisma.TransactionClient, ventureId: string): Promise<TableCounts> {
  return {
    VentureLink: await client.ventureLink.count({ where: { OR: [{ fromId: ventureId }, { toId: ventureId }] } }),
    ScenarioState: await client.scenarioState.count({ where: { ventureId } }),
    StepProgress: await client.stepProgress.count({ where: { ventureId } }),
    Figure: await client.figure.count({ where: { ventureId } }),
    WatchedBusiness: await client.watchedBusiness.count({ where: { ventureId } }),
    "Expense.ventureId": await client.expense.count({ where: { ventureId } }),
    "PersonStatement.ventureId": await client.personStatement.count({ where: { ventureId } }),
  };
}

export async function deleteIdea(prisma: PrismaClient, ventureId: string, _request: { seen: unknown }, _files: DeleteFiles = {}) {
  const row = await prisma.venture.findUnique({ where: { id: ventureId }, select: { scenarioSeedKey: true } });
  if (!row) throw new IdeaNotFoundError();
  await prisma.venture.delete({ where: { id: ventureId } });
  return { status: "deleted" as const, scenarioSeedKey: row.scenarioSeedKey, wiped: false };
}
