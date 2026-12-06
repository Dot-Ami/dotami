import { randomUUID } from "node:crypto";

import { EmploymentStatus, Prisma, Province, VentureStage, VentureType, type PrismaClient } from "@prisma/client";

import {
  IdeaFileError,
  checkIdeaContent,
  type IdeaFileContent,
  type JsonValue,
} from "@/desktop/idea-file.mjs";

/**
 * One idea's rows, out of the data file and back in (story S2.5.51, pull request 2; the layout and its privacy
 * review are docs/architecture/idea-files.md). The wrapper that locks, writes and reads the file is
 * desktop/idea-file.mjs; this is the other half: what goes into it, and how it comes back.
 *
 * `readIdea` takes the idea's OWN answers and nothing else (the maintainer's f5 A, f6 A, f8 A of 2026-11-29): the
 * idea, its map's progress, its steps' progress, its figures, the businesses its person is watching (unless
 * they unticked the box that says so, f7 B) and the sentence typed for it. It reads the other idea tables only
 * to COUNT what stays behind (links to other ideas, expense records, receipts), and never writes. It makes no
 * request, opens no file and has no way to reach a key.
 *
 * `placeIdea` writes one idea back in ONE transaction, as a second idea beside whatever is here (a new map key,
 * every row new) or as the same idea (the map's own key kept, for after the person has chosen to replace one).
 * Nothing is asked here: which of those, and the question that goes with it, is the screen's, in a later pull
 * request. Nothing calls either function yet.
 */

const STUB_EMAIL = process.env.STUB_USER_EMAIL ?? "stub@dotami.local";

/** The idea isn't in this data file (never was, or already deleted). */
export class IdeaNotHere extends Error {
  constructor() {
    super("That idea isn't in this data file, so nothing was saved.");
    this.name = "IdeaNotHere";
  }
}

/** Placing the idea as the same idea, but one with its map key is still here. Nothing was written. */
export class IdeaAlreadyHere extends Error {
  constructor() {
    super("An idea with the same map key is already here, so nothing was opened.");
    this.name = "IdeaAlreadyHere";
  }
}

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);
const json = (v: Prisma.JsonValue): JsonValue => v as JsonValue;

/**
 * The idea with this id, as an idea file holds it. Throws IdeaNotHere for an id that isn't in the data file.
 * `includeWatched: false` leaves the businesses out and counts them in `leftOut` instead.
 */
export async function readIdea(
  prisma: PrismaClient,
  ventureId: string,
  { includeWatched = true }: { includeWatched?: boolean } = {},
): Promise<IdeaFileContent> {
  // One batch, so the counts and the rows come from the same moment of the data file.
  const [row, statements, links, expenseRecords, receipts] = await prisma.$transaction([
    prisma.venture.findUnique({
      where: { id: ventureId },
      include: {
        scenarioState: true,
        // Ordered by what the rows say, never by their ids, so the same idea reads back in the same order anywhere.
        stepProgress: { orderBy: [{ roadId: "asc" }, { stepId: "asc" }] },
        figures: { orderBy: [{ proposedAt: "asc" }, { periodStart: "asc" }, { kind: "asc" }, { amountCents: "asc" }] },
        watchedBusinesses: { orderBy: [{ addedAt: "asc" }, { nameAsTyped: "asc" }] },
      },
    }),
    prisma.personStatement.findMany({ where: { ventureId }, orderBy: [{ saidAt: "asc" }, { createdAt: "asc" }, { text: "asc" }] }),
    prisma.ventureLink.count({ where: { OR: [{ fromId: ventureId }, { toId: ventureId }] } }),
    prisma.expense.count({ where: { ventureId } }),
    prisma.receipt.count({ where: { expense: { ventureId } } }),
  ]);
  if (!row) throw new IdeaNotHere();

  return {
    idea: {
      scenarioSeedKey: row.scenarioSeedKey,
      venture: {
        name: row.name,
        type: row.type,
        province: row.province,
        targetRevenueY1: row.targetRevenueY1,
        targetRevenueY3: row.targetRevenueY3,
        structure: row.structure,
        structureSource: row.structureSource,
        hireFirst: row.hireFirst,
        activityTags: row.activityTags as string[],
        capitalPurchasePlanned: row.capitalPurchasePlanned,
        employmentStatus: row.employmentStatus,
        stage: row.stage,
        notes: row.notes,
        goals: row.goals as string[],
        roadId: row.roadId,
        roadChosenAt: iso(row.roadChosenAt),
        forkPicks: row.forkPicks as { [key: string]: JsonValue },
        targetMonth: row.targetMonth,
        targetMonthSetAt: iso(row.targetMonthSetAt),
        lookingFor: row.lookingFor,
        lookingForSetAt: iso(row.lookingForSetAt),
        notSaid: row.notSaid as string[],
        occupationCode: row.occupationCode,
        occupationPickedAt: iso(row.occupationPickedAt),
        landscapeArea: row.landscapeArea,
        landscapeAreaSetAt: iso(row.landscapeAreaSetAt),
        economicRegion: row.economicRegion,
        economicRegionSetAt: iso(row.economicRegionSetAt),
        createdAt: row.createdAt.toISOString(),
      },
      scenarioState: row.scenarioState
        ? {
            activeNodeIds: json(row.scenarioState.activeNodeIds),
            completedNodeIds: json(row.scenarioState.completedNodeIds),
            ghostedNodeIds: json(row.scenarioState.ghostedNodeIds),
            activeBranches: json(row.scenarioState.activeBranches),
          }
        : null,
      stepProgress: row.stepProgress.map((s) => ({
        roadId: s.roadId,
        stepId: s.stepId,
        status: s.status,
        doneWhenIds: s.doneWhenIds as string[],
        changes: s.changes as JsonValue[],
        createdAt: s.createdAt.toISOString(),
      })),
      figures: row.figures.map((f) => ({
        kind: f.kind,
        periodStart: f.periodStart.toISOString(),
        periodEnd: f.periodEnd.toISOString(),
        amountCents: f.amountCents.toString(),
        currency: f.currency,
        sourceKind: f.sourceKind,
        sourceLabel: f.sourceLabel,
        sourceRows: f.sourceRows,
        taxYear: f.taxYear,
        formLine: f.formLine,
        roadId: f.roadId,
        roadStepId: f.roadStepId,
        costLineId: f.costLineId,
        amountFrom: f.amountFrom,
        status: f.status,
        editedByPerson: f.editedByPerson,
        proposedAt: f.proposedAt.toISOString(),
        confirmedAt: iso(f.confirmedAt),
        retractedAt: iso(f.retractedAt),
      })),
      watchedBusinesses: includeWatched
        ? row.watchedBusinesses.map((w) => ({
            nameAsTyped: w.nameAsTyped,
            url: w.url,
            note: w.note,
            adLinks: w.adLinks as JsonValue[],
            addedAt: w.addedAt.toISOString(),
          }))
        : [],
      statements: statements.map((s) => ({ text: s.text, saidAt: s.saidAt.toISOString(), kind: s.kind })),
    },
    leftOut: { links, expenseRecords, receipts, watchedBusinesses: includeWatched ? 0 : row.watchedBusinesses.length },
  };
}

/** The idea already here with the same map key as this file's, or null. An idea saved before maps had a key is never "here". */
export async function findIdeaHere(prisma: PrismaClient, content: IdeaFileContent): Promise<{ ventureId: string } | null> {
  const key = content.idea.scenarioSeedKey;
  if (key === null) return null;
  const found = await prisma.venture.findUnique({ where: { scenarioSeedKey: key }, select: { id: true } });
  return found ? { ventureId: found.id } : null;
}

const notAllowed = (what: string) => {
  const error = new IdeaFileError("content-not-allowed", "This file holds something an idea file may not hold, so it wasn't opened. Nothing was changed.");
  error.where = what;
  return error;
};

/** The file's enum names must be ones this DotAmi has; anything else would be refused by the data file part-way in. */
function checkNames(venture: IdeaFileContent["idea"]["venture"]): void {
  if (!Object.values(VentureType).includes(venture.type as VentureType)) throw notAllowed("venture.type");
  if (!Object.values(Province).includes(venture.province as Province)) throw notAllowed("venture.province");
  if (!Object.values(VentureStage).includes(venture.stage as VentureStage)) throw notAllowed("venture.stage");
  if (!Object.values(EmploymentStatus).includes(venture.employmentStatus as EmploymentStatus)) throw notAllowed("venture.employmentStatus");
}

const date = (s: string) => new Date(s);
const dateOrNull = (s: string | null) => (s === null ? null : new Date(s));
const input = (v: JsonValue) => v as Prisma.InputJsonValue;

/**
 * Writes the idea into the data file, in ONE transaction: anything that fails leaves the data file as it was.
 *
 *  - `as: "second"`: a new idea beside whatever is here, with a new map key.
 *  - `as: "same"`: the file's own map key is kept. If an idea with that key is still here, nothing is written and
 *    IdeaAlreadyHere is thrown (the caller removes the idea it is replacing, after its safety copy, first).
 *
 * Every row is new, with its own new id; the idea is tied to the person who opens it. The sentence typed for the
 * idea comes back with its original day. If the same words with the same day are among the statements tied to no
 * idea (what Delete leaves behind), that statement is tied to the idea instead of adding it twice: the one
 * change this ever makes to a statement row, never to its words or day.
 */
export async function placeIdea(
  prisma: PrismaClient,
  content: IdeaFileContent,
  { as }: { as: "same" | "second" },
): Promise<{ ventureId: string; scenarioSeedKey: string | null }> {
  checkIdeaContent(content);
  const { idea } = content;
  checkNames(idea.venture);
  const v = idea.venture;
  const seedKey = as === "second" ? randomUUID() : idea.scenarioSeedKey;

  return prisma.$transaction(
    async (tx) => {
      if (seedKey !== null && (await tx.venture.count({ where: { scenarioSeedKey: seedKey } })) > 0) throw new IdeaAlreadyHere();
      // The same person row the rest of the app finds (lib/db/ensure-venture-from-scenario.ts).
      const user = await tx.user.upsert({ where: { email: STUB_EMAIL }, create: { email: STUB_EMAIL, name: "Stub user" }, update: {} });

      const created = await tx.venture.create({
        data: {
          userId: user.id,
          scenarioSeedKey: seedKey,
          name: v.name,
          type: v.type as VentureType,
          province: v.province as Province,
          targetRevenueY1: v.targetRevenueY1,
          targetRevenueY3: v.targetRevenueY3,
          structure: v.structure,
          structureSource: v.structureSource,
          hireFirst: v.hireFirst,
          activityTags: v.activityTags,
          capitalPurchasePlanned: v.capitalPurchasePlanned,
          employmentStatus: v.employmentStatus as EmploymentStatus,
          stage: v.stage as VentureStage,
          notes: v.notes,
          goals: v.goals,
          roadId: v.roadId,
          roadChosenAt: dateOrNull(v.roadChosenAt),
          forkPicks: input(v.forkPicks),
          targetMonth: v.targetMonth,
          targetMonthSetAt: dateOrNull(v.targetMonthSetAt),
          lookingFor: v.lookingFor,
          lookingForSetAt: dateOrNull(v.lookingForSetAt),
          notSaid: v.notSaid,
          occupationCode: v.occupationCode,
          occupationPickedAt: dateOrNull(v.occupationPickedAt),
          landscapeArea: v.landscapeArea,
          landscapeAreaSetAt: dateOrNull(v.landscapeAreaSetAt),
          economicRegion: v.economicRegion,
          economicRegionSetAt: dateOrNull(v.economicRegionSetAt),
          createdAt: date(v.createdAt),
          scenarioState: idea.scenarioState
            ? {
                create: {
                  activeNodeIds: input(idea.scenarioState.activeNodeIds),
                  completedNodeIds: input(idea.scenarioState.completedNodeIds),
                  ghostedNodeIds: input(idea.scenarioState.ghostedNodeIds),
                  activeBranches: input(idea.scenarioState.activeBranches),
                },
              }
            : undefined,
          stepProgress: {
            create: idea.stepProgress.map((s) => ({
              roadId: s.roadId,
              stepId: s.stepId,
              status: s.status,
              doneWhenIds: s.doneWhenIds,
              changes: input(s.changes),
              createdAt: date(s.createdAt),
            })),
          },
          figures: {
            create: idea.figures.map((f) => ({
              kind: f.kind,
              periodStart: date(f.periodStart),
              periodEnd: date(f.periodEnd),
              amountCents: BigInt(f.amountCents),
              currency: f.currency,
              sourceKind: f.sourceKind,
              sourceLabel: f.sourceLabel,
              sourceRows: f.sourceRows,
              taxYear: f.taxYear,
              formLine: f.formLine,
              roadId: f.roadId,
              roadStepId: f.roadStepId,
              costLineId: f.costLineId,
              amountFrom: f.amountFrom,
              status: f.status,
              editedByPerson: f.editedByPerson,
              proposedAt: date(f.proposedAt),
              confirmedAt: dateOrNull(f.confirmedAt),
              retractedAt: dateOrNull(f.retractedAt),
            })),
          },
          watchedBusinesses: {
            create: idea.watchedBusinesses.map((w) => ({
              nameAsTyped: w.nameAsTyped,
              url: w.url,
              note: w.note,
              adLinks: input(w.adLinks),
              addedAt: date(w.addedAt),
            })),
          },
        },
        select: { id: true },
      });

      // The sentence typed for the idea, once, with the day the person said it.
      for (const s of idea.statements) {
        const saidAt = date(s.saidAt);
        const left = await tx.personStatement.findFirst({ where: { userId: user.id, text: s.text, saidAt, kind: s.kind, ventureId: null } });
        if (left) await tx.personStatement.update({ where: { id: left.id }, data: { ventureId: created.id } });
        else await tx.personStatement.create({ data: { userId: user.id, text: s.text, saidAt, kind: s.kind, ventureId: created.id } });
      }
      return { ventureId: created.id, scenarioSeedKey: seedKey };
    },
    // A big idea takes longer than Prisma's 5-second default; the person is waiting on this one.
    { timeout: 60_000, maxWait: 10_000 },
  );
}
