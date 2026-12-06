/**
 * Idea files (S2.5.51, pull request 2; docs/architecture/idea-files.md): one idea goes out to a locked
 * file and comes back the same. The planted mistakes come first in each group: a changed byte is refused,
 * a key or another idea's row inside the file fails, a file with no lock or a newer layout is refused, and a
 * real layout-1 file is kept as a test so no later layout can stop opening it.
 *
 * The wrapper tests need no database. The rows tests run on throwaway migrated SQLite files through Prisma,
 * the library the app really uses, with two markers: one in everything that belongs to the idea saved, one
 * in everything that doesn't, so finding the second anywhere in the file's readable content is the failure.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Prisma, type PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createDatabaseClient } from "@/lib/db/client";
import { ensureVentureFromScenario } from "@/lib/db/ensure-venture-from-scenario";
import { firstWordsOf, listVentures } from "@/lib/db/ventures";
import { IdeaAlreadyHere, findIdeaHere, placeIdea, readIdea } from "@/lib/idea-file/rows";
import { countIdeaHoldings, deleteIdea } from "@/lib/privacy/delete-idea";
import { BackupError, readBackup } from "../desktop/backup.mjs";
import {
  CATALOGS_VERSION,
  IDEA_FILE_EXTENSION,
  IDEA_FILE_FIELDS,
  IDEA_FILE_LAYOUT,
  IdeaFileError,
  LEFT_OUT_COLUMNS,
  checkIdeaContent,
  readIdeaFile,
  sealIdeaFile,
  writeIdeaFile,
  type IdeaFileContent,
} from "../desktop/idea-file.mjs";
import { demoScenarios } from "../prisma/seed-data";
import { migratedFile } from "./helpers/migrated-db";

// Each database test migrates its own file, and each lock or unlock runs scrypt (about a quarter of a
// second): vitest's 5-second default made the whole-suite run fail at random.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const root = mkdtempSync(path.join(tmpdir(), "dotami-idea-file-"));
const clients: PrismaClient[] = [];
afterAll(async () => {
  for (const c of clients) await c.$disconnect();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const PASSPHRASE = "correct horse";
const FIXTURES = path.join(process.cwd(), "tests", "fixtures");
/** Words that belong to the idea that is saved; they must come back. */
const MINE = "zq-mine-4471";
/** Words that belong to everything else in the data file; finding one in an idea file is the failure. */
const OTHER = "zq-other-9182";
const KEY_BYTES = "zq-key-bytes-5503";

let counter = 0;
/** A new empty folder under the root. */
function folder(name: string): string {
  const dir = path.join(root, `${name}-${(counter += 1)}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** A migrated, empty data file in its own folder, with a Prisma client on it. */
function makeDb(name: string) {
  const dir = folder(name);
  const file = migratedFile(path.join(dir, "dotami.db"));
  const prisma = createDatabaseClient({ url: `file:${file.replace(/\\/g, "/")}` });
  clients.push(prisma);
  return { dir, file, prisma };
}

/** The bytes of a file as the readable text a person could find with a text editor. */
const asText = (bytes: Buffer) => bytes.toString("latin1");

/** A small idea made by hand, for the wrapper tests that need no database. */
function sampleContent(): IdeaFileContent {
  return JSON.parse(readFileSync(path.join(FIXTURES, "idea-files", "layout-1-content.json"), "utf8")) as IdeaFileContent;
}

const NOW = () => Date.UTC(2026, 11, 6, 12, 0, 0);

/** The IdeaFileError kind a call throws, or "no error" so a missing refusal fails the comparison. */
function kindOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof IdeaFileError ? error.kind : `other error: ${(error as Error).message}`;
  }
  return "no error";
}

/** Writes sampleContent() to a fresh file and returns its path. */
function savedSample(content: IdeaFileContent = sampleContent()): string {
  const out = path.join(folder("saved"), `idea.${IDEA_FILE_EXTENSION}`);
  writeIdeaFile(out, content, { passphrase: PASSPHRASE, appVersion: "0.4.1", now: NOW });
  return out;
}

/** The file with one byte changed. */
function withByteChanged(file: string, at: number): string {
  const bytes = readFileSync(file);
  bytes[at] ^= 0xff;
  const copy = path.join(folder("changed"), `idea.${IDEA_FILE_EXTENSION}`);
  writeFileSync(copy, bytes);
  return copy;
}

/** Splits a file into its parts, lets the test change the header, and puts it back together (the tag no longer fits). */
function rewriteHeader(file: string, change: (header: Record<string, unknown>) => void): string {
  const magic = Buffer.from("DOTAMI-IDEA\n", "ascii").length;
  const bytes = readFileSync(file);
  const headerEnd = magic + 4 + bytes.readUInt32BE(magic);
  const header = JSON.parse(bytes.toString("utf8", magic + 4, headerEnd));
  change(header);
  const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(headerBytes.length);
  const copy = path.join(folder("header"), `idea.${IDEA_FILE_EXTENSION}`);
  writeFileSync(copy, Buffer.concat([bytes.subarray(0, magic), length, headerBytes, bytes.subarray(headerEnd)]));
  return copy;
}

// ---------------------------------------------------------------------------------------------------
// The wrapper
// ---------------------------------------------------------------------------------------------------

describe("idea file wrapper: locked, with its own first line", () => {
  it("writes a locked file that starts with its own first line and reads back the same idea", () => {
    const content = sampleContent();
    const file = savedSample(content);
    const bytes = readFileSync(file);
    expect(bytes.subarray(0, 12).toString("ascii")).toBe("DOTAMI-IDEA\n");
    const { header, content: back } = readIdeaFile(file, { passphrase: PASSPHRASE });
    expect(back).toEqual(content);
    expect(header.layout).toBe(IDEA_FILE_LAYOUT);
    expect(header.appVersion).toBe("0.4.1");
    expect(header.createdAt).toBe("2026-12-06T12:00:00.000Z");
    expect(header.catalogs).toBe(CATALOGS_VERSION);
  });

  it("holds none of the person's words anywhere a text editor can read: the idea is inside the lock", () => {
    const content = sampleContent();
    const text = asText(readFileSync(savedSample(content)));
    for (const word of [content.idea.venture.name, content.idea.venture.notes, content.idea.statements[0].text]) {
      expect(word.length).toBeGreaterThan(5);
      expect(text).not.toContain(word);
    }
    // The header, which anyone can read, says what the file is and nothing about the idea.
    const magic = 12;
    const headerBytes = readFileSync(savedSample(content)).subarray(magic + 4);
    expect(headerBytes.toString("latin1")).not.toContain(content.idea.venture.name);
  });

  it("refuses an empty passphrase, and writes nothing, not even a half-written file", () => {
    const out = path.join(folder("empty"), `idea.${IDEA_FILE_EXTENSION}`);
    expect(kindOf(() => writeIdeaFile(out, sampleContent(), { passphrase: "", appVersion: "0.4.1" }))).toBe("needs-passphrase");
    expect(existsSync(out)).toBe(false);
    expect(existsSync(`${out}.partial`)).toBe(false);
  });

  it("has no way to write an unlocked file: the writer ignores an option that asks for one", () => {
    const out = path.join(folder("unlocked"), `idea.${IDEA_FILE_EXTENSION}`);
    // @ts-expect-error there is deliberately no such option
    expect(kindOf(() => writeIdeaFile(out, sampleContent(), { passphrase: "", appVersion: "0.4.1", allowUnlocked: true }))).toBe("needs-passphrase");
    expect(existsSync(out)).toBe(false);
  });

  it("refuses a file with no lock: DotAmi never writes one", () => {
    const file = savedSample();
    const unlocked = rewriteHeader(file, (h) => {
      h.encryption = null;
    });
    expect(kindOf(() => readIdeaFile(unlocked, { passphrase: PASSPHRASE }))).toBe("not-an-idea-file");
  });

  it("asks for the passphrase, and refuses a wrong one, changing nothing", () => {
    const file = savedSample();
    const before = readdirSync(path.dirname(file));
    expect(kindOf(() => readIdeaFile(file, { passphrase: "" }))).toBe("needs-passphrase");
    expect(kindOf(() => readIdeaFile(file, { passphrase: "wrong horse" }))).toBe("cannot-decrypt");
    expect(readdirSync(path.dirname(file))).toEqual(before);
  });

  it("refuses a file with one changed byte, wherever it is", () => {
    const file = savedSample();
    const size = readFileSync(file).length;
    const headerLength = readFileSync(file).readUInt32BE(12);
    const positions = [
      12 + 4 + 10, // inside the header
      12 + 4 + headerLength, // the first byte of the locked part
      size - 17, // the last byte of the locked part
      size - 1, // the last byte of the tag
    ];
    for (const at of positions) {
      const kind = kindOf(() => readIdeaFile(withByteChanged(file, at), { passphrase: PASSPHRASE }));
      expect(["cannot-decrypt", "not-an-idea-file", "damaged"], `byte ${at}`).toContain(kind);
      expect(kind, `byte ${at}`).not.toBe("no error");
    }
  });

  it("refuses a file cut short or with something added, as damaged", () => {
    const file = savedSample();
    const bytes = readFileSync(file);
    const cut = path.join(folder("cut"), "cut.dotami-idea");
    writeFileSync(cut, bytes.subarray(0, bytes.length - 1));
    expect(kindOf(() => readIdeaFile(cut, { passphrase: PASSPHRASE }))).toBe("damaged");
    const longer = path.join(folder("longer"), "longer.dotami-idea");
    writeFileSync(longer, Buffer.concat([bytes, Buffer.from("x")]));
    expect(kindOf(() => readIdeaFile(longer, { passphrase: PASSPHRASE }))).toBe("damaged");
  });

  it("refuses a changed header even when the locked part is untouched: the lock covers the header", () => {
    const file = savedSample();
    const changed = rewriteHeader(file, (h) => {
      h.appVersion = "9.9.9";
    });
    expect(kindOf(() => readIdeaFile(changed, { passphrase: PASSPHRASE }))).toBe("cannot-decrypt");
  });

  it("refuses files that aren't idea files: random bytes, an empty file, a backup, a raw database", () => {
    const dir = folder("foreign");
    const random = path.join(dir, "random.dotami-idea");
    writeFileSync(random, Buffer.from(Array.from({ length: 500 }, (_, i) => (i * 37) % 251)));
    const empty = path.join(dir, "empty.dotami-idea");
    writeFileSync(empty, Buffer.alloc(0));
    const backup = path.join(FIXTURES, "backups", "format-2-locked.dotami-backup");
    const database = migratedFile(path.join(dir, "raw.db"));
    for (const file of [random, empty, backup, database]) {
      expect(kindOf(() => readIdeaFile(file, { passphrase: PASSPHRASE })), path.basename(file)).toBe("not-an-idea-file");
    }
  });

  it("is never mistaken for a backup, and a backup never for an idea file (each has its own first line)", () => {
    const file = savedSample();
    let kind = "no error";
    try {
      readBackup(file, { passphrase: PASSPHRASE });
    } catch (error) {
      kind = error instanceof BackupError ? error.kind : "other error";
    }
    expect(kind).toBe("not-a-backup");
  });

  it("refuses a file whose header asks for a lock other than the one DotAmi writes", () => {
    const file = savedSample();
    const weak = rewriteHeader(file, (h) => {
      (h.encryption as Record<string, unknown>).N = 1024;
    });
    expect(kindOf(() => readIdeaFile(weak, { passphrase: PASSPHRASE }))).toBe("not-an-idea-file");
  });

  it("uses the backup's own lock settings", () => {
    // The header of a real locked backup, read as text: its encryption block is the settings every backup has.
    const bytes = readFileSync(path.join(FIXTURES, "backups", "format-2-locked.dotami-backup"));
    const magic = Buffer.from("DOTAMI-BACKUP\n", "ascii").length;
    const backupHeader = JSON.parse(bytes.toString("utf8", magic + 4, magic + 4 + bytes.readUInt32BE(magic)));
    const { header } = readIdeaFile(savedSample(), { passphrase: PASSPHRASE });
    const pick = ({ cipher, kdf, N, r, p }: Record<string, unknown>) => ({ cipher, kdf, N, r, p });
    expect(pick(header.encryption)).toEqual(pick(backupHeader.encryption));
  });

  it("leaves nothing behind when the file can't be written, and replaces an older file whole when it can", () => {
    const missing = path.join(folder("none"), "no-such-folder", `idea.${IDEA_FILE_EXTENSION}`);
    expect(() => writeIdeaFile(missing, sampleContent(), { passphrase: PASSPHRASE, appVersion: "0.4.1" })).toThrow();
    expect(existsSync(`${missing}.partial`)).toBe(false);

    const out = path.join(folder("again"), `idea.${IDEA_FILE_EXTENSION}`);
    writeFileSync(out, "an older file");
    writeIdeaFile(out, sampleContent(), { passphrase: PASSPHRASE, appVersion: "0.4.1" });
    expect(readdirSync(path.dirname(out))).toEqual([path.basename(out)]);
    expect(readIdeaFile(out, { passphrase: PASSPHRASE }).content).toEqual(sampleContent());
  });
});

describe("idea file versions", () => {
  it("opens the real layout-1 file kept as a test: older files always open", () => {
    const { header, content } = readIdeaFile(path.join(FIXTURES, "idea-files", "layout-1.dotami-idea"), { passphrase: "layout one" });
    expect(header.layout).toBe(1);
    expect(content).toEqual(sampleContent());
  });

  it("refuses a newer layout with words that say what to do, before it asks for anything else", () => {
    const newer = rewriteHeader(savedSample(), (h) => {
      h.layout = 2;
    });
    expect(kindOf(() => readIdeaFile(newer, { passphrase: PASSPHRASE }))).toBe("newer-layout");
    expect(kindOf(() => readIdeaFile(newer, { passphrase: "" }))).toBe("newer-layout");
    try {
      readIdeaFile(newer, { passphrase: PASSPHRASE });
    } catch (error) {
      expect((error as Error).message).toContain("Update DotAmi first");
    }
  });

  it("says layout 1 was written for the catalog version that exists", () => {
    expect(existsSync(path.join(process.cwd(), "lib", "engines", "roads", CATALOGS_VERSION))).toBe(true);
  });
});

describe("idea file content: only what the layout names, field by field", () => {
  /** A file that is whole and unlocks but holds `content`, made by the wrapper alone so nothing checks it first. */
  function sealed(content: unknown): string {
    const out = path.join(folder("sealed"), `idea.${IDEA_FILE_EXTENSION}`);
    writeFileSync(out, sealIdeaFile(content, { passphrase: PASSPHRASE, appVersion: "0.4.1", now: NOW }));
    return out;
  }
  const mutate = (change: (c: any) => void) => {
    const c = sampleContent() as any;
    change(c);
    return c;
  };

  const planted: [string, (c: any) => void][] = [
    ["a key at the top", (c) => (c.key = KEY_BYTES)],
    ["a key inside the idea", (c) => (c.idea.databaseKey = KEY_BYTES)],
    ["a link to another idea", (c) => (c.idea.links = [{ toId: "other-idea", note: OTHER }])],
    ["another idea's row among the figures (with its own idea's id)", (c) => c.idea.figures.push({ ...c.idea.figures[0], ventureId: "other-idea" })],
    ["a statement about the person, with a user id", (c) => (c.idea.statements[0].userId = "someone")],
    ["an expense record", (c) => (c.idea.expenses = [{ paidTo: OTHER }])],
    ["a setting", (c) => (c.settings = { "figure-reminders": { ideaIds: [] } })],
    ["the idea's id", (c) => (c.idea.venture.id = "cabc")],
    ["a missing field", (c) => delete c.idea.venture.notes],
    ["a number where text belongs", (c) => (c.idea.figures[0].amountCents = 123)],
    ["an amount that isn't whole cents", (c) => (c.idea.figures[0].amountCents = "12.5")],
    ["a day that isn't a day", (c) => (c.idea.venture.createdAt = "yesterday")],
    ["the same step twice", (c) => c.idea.stepProgress.push({ ...c.idea.stepProgress[0] })],
    ["a count that isn't a count", (c) => (c.leftOut.links = -1)],
    ["a hidden property named __proto__", (c) => Object.defineProperty(c.idea.venture, "__proto__", { value: { x: 1 }, enumerable: true })],
  ];

  for (const [name, change] of planted) {
    it(`refuses ${name}, and the writer won't make one`, () => {
      const content = mutate(change);
      expect(kindOf(() => checkIdeaContent(content))).toBe("content-not-allowed");
      // The wrapper alone can make such a file (a hand-made one would be); the reader still refuses it.
      expect(kindOf(() => readIdeaFile(sealed(content), { passphrase: PASSPHRASE }))).toBe("content-not-allowed");
      // The writer refuses to write it, and leaves nothing on the disk.
      const out = path.join(folder("refused"), `idea.${IDEA_FILE_EXTENSION}`);
      expect(kindOf(() => writeIdeaFile(out, content, { passphrase: PASSPHRASE, appVersion: "0.4.1" }))).toBe("content-not-allowed");
      expect(existsSync(out) || existsSync(`${out}.partial`)).toBe(false);
    });
  }

  it("accepts the sample as it is", () => {
    expect(() => checkIdeaContent(sampleContent())).not.toThrow();
  });
});

// ---------------------------------------------------------------------------------------------------
// One idea's rows
// ---------------------------------------------------------------------------------------------------

/** Two ideas, with what belongs to idea A carrying MINE and everything else carrying OTHER. Returns A's and B's ids. */
async function seedTwoIdeas(prisma: PrismaClient, dir: string) {
  const a = (await ensureVentureFromScenario(prisma, demoScenarios[0])).ventureId;
  const b = (await ensureVentureFromScenario(prisma, demoScenarios[1])).ventureId;
  const user = await prisma.user.findFirstOrThrow();

  await prisma.venture.update({
    where: { id: a },
    data: {
      notes: `note ${MINE}`,
      goals: ["goal-one", "goal-two"],
      roadId: "road-invented-test-only",
      roadChosenAt: new Date("2026-09-02T10:00:00.123Z"),
      forkPicks: { "fork-x": { stepId: "step-x", pickedAt: "2026-09-03T00:00:00.000Z" } },
      targetMonth: "2029-05",
      targetMonthSetAt: new Date("2026-09-04T09:00:00.000Z"),
      lookingFor: "business",
      lookingForSetAt: new Date("2026-09-04T09:00:00.000Z"),
      occupationCode: "72311.00",
      occupationPickedAt: new Date("2026-09-05T09:00:00.000Z"),
    },
  });
  await prisma.venture.update({ where: { id: b }, data: { notes: `note ${OTHER}`, goals: [OTHER] } });

  await prisma.stepProgress.create({
    data: {
      ventureId: a,
      roadId: "road-invented-test-only",
      stepId: "step-invented-train",
      status: "done",
      doneWhenIds: ["dw-1", "dw-2"],
      changes: [
        { at: "2026-09-01T10:00:00.000Z", status: "doing" },
        { at: "2026-09-02T10:00:00.000Z", status: "done" },
      ],
    },
  });
  await prisma.stepProgress.create({ data: { ventureId: b, roadId: "road-invented-test-only", stepId: "step-invented-train", status: "doing", doneWhenIds: [OTHER] } });

  const figure = (ventureId: string, label: string, cents: bigint, status = "confirmed") =>
    prisma.figure.create({
      data: {
        ventureId,
        kind: "gross-revenue",
        periodStart: new Date("2026-08-01T00:00:00Z"),
        periodEnd: new Date("2026-08-31T00:00:00Z"),
        amountCents: cents,
        sourceKind: "file",
        sourceLabel: `sales ${label}.xlsx`,
        sourceRows: 12,
        status,
        confirmedAt: status === "confirmed" ? new Date("2026-09-02T10:11:12.345Z") : null,
      },
    });
  await figure(a, MINE, BigInt(123_456));
  // Above what a JavaScript number holds exactly, and taken back: a rounded or dropped figure shows here.
  await figure(a, `${MINE}-big`, 9_007_199_254_740_993n, "retracted");
  await figure(b, OTHER, BigInt(999));

  await prisma.watchedBusiness.create({
    data: {
      ventureId: a,
      nameAsTyped: `rival ${MINE}`,
      url: "https://example.org/rival",
      note: `their note ${MINE}`,
      adLinks: [{ url: "https://example.org/ad", seenOn: "2026-09-03" }],
    },
  });
  await prisma.watchedBusiness.create({ data: { ventureId: b, nameAsTyped: `rival ${OTHER}`, adLinks: [] } });

  // The sentence typed for A is A's; the person's own statements and where they want to be are not.
  await prisma.personStatement.create({ data: { userId: user.id, text: `sentence ${MINE}`, saidAt: new Date("2026-08-30T00:00:00Z"), ventureId: a } });
  await prisma.personStatement.create({ data: { userId: user.id, text: `about me ${OTHER}`, saidAt: new Date("2026-08-30T00:00:00Z") } });
  await prisma.personStatement.create({ data: { userId: user.id, text: `destination ${OTHER}`, saidAt: new Date("2026-08-31T00:00:00Z"), kind: "destination" } });

  // A link to B, an expense record on A with a receipt, and the rest of the data file: none of it is A's own answers.
  await prisma.ventureLink.create({ data: { fromId: a, toId: b, kind: "RELATED", note: `link ${OTHER}` } });
  const expense = await prisma.expense.create({
    data: {
      ventureId: a,
      date: new Date("2026-08-15T00:00:00Z"),
      amountCents: BigInt(4_599),
      paidTo: `seller ${OTHER}`,
      whatFor: "printer paper",
      sourceKind: "typed",
      sourceLabel: "typed by you",
      status: "agreed",
      agreedAt: new Date("2026-08-16T00:00:00Z"),
    },
  });
  await prisma.receipt.create({ data: { id: "a".repeat(32), expenseId: expense.id, type: "image/png", bytes: 10, sha256: "0".repeat(64) } });
  await prisma.skillMark.create({ data: { userId: user.id, ownLabel: `skill ${OTHER}`, mark: "learning" } });
  await prisma.personFigure.create({ data: { userId: user.id, kind: "income-wanted", amountCents: BigInt(7_000_000), per: "year", sourceKind: "typed", sourceLabel: `typed ${OTHER}`, status: "confirmed" } });
  await prisma.setting.create({ data: { key: "figure-reminders", value: JSON.stringify({ cadences: ["yearly"], ideaIds: [a, b], dismissed: [], note: OTHER }) } });
  await prisma.sourceAccount.create({ data: { name: `Chequing ${OTHER}`, allowance: "always", agreedAt: new Date("2026-09-01T00:00:00Z") } });
  // Keys beside the data file, as the desktop app keeps them: the writer must never go near them.
  writeFileSync(path.join(dir, "database.key"), KEY_BYTES);
  writeFileSync(path.join(dir, "receipts.key"), KEY_BYTES);

  return { a, b, userId: user.id };
}

/** Everything a person could read in an idea file saved from the data file: the wrapper's readable header and the content. */
function readableOf(file: string, content: unknown): string {
  return asText(readFileSync(file)) + JSON.stringify(content);
}

describe("one idea out of the data file: its own answers, and nothing else", () => {
  let db: ReturnType<typeof makeDb>;
  let ids: { a: string; b: string; userId: string };
  beforeAll(async () => {
    db = makeDb("source");
    ids = await seedTwoIdeas(db.prisma, db.dir);
  });

  it("carries the idea's own answers, word for word, and counts what it left out", async () => {
    const content = await readIdea(db.prisma, ids.a);
    expect(content.idea.venture.notes).toBe(`note ${MINE}`);
    expect(content.idea.venture.goals).toEqual(["goal-one", "goal-two"]);
    expect(content.idea.venture.roadId).toBe("road-invented-test-only");
    expect(content.idea.venture.roadChosenAt).toBe("2026-09-02T10:00:00.123Z");
    expect(content.idea.venture.province).toBe("AB");
    expect(content.idea.scenarioSeedKey).toBe(demoScenarios[0].id);
    expect(content.idea.scenarioState).not.toBeNull();
    expect(content.idea.stepProgress).toHaveLength(1);
    expect(content.idea.stepProgress[0].changes).toHaveLength(2);
    // Both figures, the taken-back one too, and the big one exactly.
    expect(content.idea.figures.map((f) => f.amountCents).sort()).toEqual(["123456", "9007199254740993"]);
    expect(content.idea.watchedBusinesses).toHaveLength(1);
    expect(content.idea.statements).toEqual([{ text: `sentence ${MINE}`, saidAt: "2026-08-30T00:00:00.000Z", kind: null }]);
    expect(content.leftOut).toEqual({ links: 1, expenseRecords: 1, receipts: 1, watchedBusinesses: 0 });
    expect(() => checkIdeaContent(content)).not.toThrow();
  });

  it("holds nothing of the rest of the data file: no other idea, link, key, setting, account or statement about the person", async () => {
    const content = await readIdea(db.prisma, ids.a);
    const out = path.join(folder("leak"), `idea.${IDEA_FILE_EXTENSION}`);
    writeIdeaFile(out, content, { passphrase: PASSPHRASE, appVersion: "0.4.1" });
    const readable = readableOf(out, readIdeaFile(out, { passphrase: PASSPHRASE }).content);
    for (const forbidden of [OTHER, KEY_BYTES, ids.a, ids.b, ids.userId, "figure-reminders", "database.key", "receipts.key", "destination"]) {
      expect(readable, forbidden).not.toContain(forbidden);
    }
    // The idea's own words did make it.
    expect(readable).toContain(MINE);
    // ... and nothing of the file's name or place is in what it holds.
    expect(readable).not.toContain(path.basename(out));
    expect(readable).not.toContain(db.dir);
  });

  it("leaves the watched businesses out when the person unticks the box, and says how many", async () => {
    const content = await readIdea(db.prisma, ids.a, { includeWatched: false });
    expect(content.idea.watchedBusinesses).toEqual([]);
    expect(content.leftOut.watchedBusinesses).toBe(1);
    expect(JSON.stringify(content)).not.toContain(`rival ${MINE}`);
    expect(() => checkIdeaContent(content)).not.toThrow();
  });

  it("is readonly: saving an idea changes nothing in the data file", async () => {
    const before = await Promise.all([
      db.prisma.venture.findMany({ orderBy: { id: "asc" } }),
      db.prisma.figure.count(),
      db.prisma.personStatement.count(),
      db.prisma.setting.findMany(),
    ]);
    await readIdea(db.prisma, ids.a);
    const after = await Promise.all([
      db.prisma.venture.findMany({ orderBy: { id: "asc" } }),
      db.prisma.figure.count(),
      db.prisma.personStatement.count(),
      db.prisma.setting.findMany(),
    ]);
    expect(after).toEqual(before);
  });

  it("says plainly when the idea isn't in the data file", async () => {
    await expect(readIdea(db.prisma, "no-such-idea")).rejects.toThrow(/isn't in this data file/);
  });

  it("names every column of the six tables as inside the layout or left out with a reason, so a new column can't be missed", () => {
    const models = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));
    const tables = {
      Venture: IDEA_FILE_FIELDS.venture,
      ScenarioState: IDEA_FILE_FIELDS.scenarioState,
      StepProgress: IDEA_FILE_FIELDS.stepProgress,
      Figure: IDEA_FILE_FIELDS.figure,
      WatchedBusiness: IDEA_FILE_FIELDS.watchedBusiness,
      PersonStatement: IDEA_FILE_FIELDS.statement,
    };
    for (const [model, inside] of Object.entries(tables)) {
      const columns = models.get(model)!.fields.filter((f) => f.kind !== "object").map((f) => f.name);
      const left = Object.keys(LEFT_OUT_COLUMNS[model as keyof typeof LEFT_OUT_COLUMNS]);
      // Every column is exactly one of: inside, or left out with a reason.
      expect(columns.filter((c) => !inside.includes(c) && !left.includes(c)), `${model}: a column no one decided`).toEqual([]);
      expect(inside.filter((c) => !columns.includes(c)), `${model}: a name in the layout that isn't a column`).toEqual([]);
      expect(left.filter((c) => !columns.includes(c) || inside.includes(c)), `${model}: a left-out name that is a column inside or isn't one`).toEqual([]);
      for (const reason of Object.values(LEFT_OUT_COLUMNS[model as keyof typeof LEFT_OUT_COLUMNS])) expect(reason.length).toBeGreaterThan(10);
    }
  });
});

describe("one idea back into a data file: the same idea, in one step", () => {
  /** A fresh data file with the one stub user the app makes. */
  async function emptyDb(name: string) {
    const db = makeDb(name);
    await db.prisma.user.create({ data: { email: "stub@dotami.local", name: "Stub user" } });
    return db;
  }

  let source: ReturnType<typeof makeDb>;
  let ids: { a: string; b: string };
  let file: string;
  beforeAll(async () => {
    source = makeDb("round");
    ids = await seedTwoIdeas(source.prisma, source.dir);
    file = path.join(folder("roundtrip"), `idea.${IDEA_FILE_EXTENSION}`);
    writeIdeaFile(file, await readIdea(source.prisma, ids.a), { passphrase: PASSPHRASE, appVersion: "0.4.1", now: NOW });
  });

  it("goes out to a file and comes back the same, answered the same by the app's own readers", async () => {
    const target = await emptyDb("target");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    expect(await findIdeaHere(target.prisma, content)).toBeNull();
    const placed = await placeIdea(target.prisma, content, { as: "same" });
    expect(placed.scenarioSeedKey).toBe(content.idea.scenarioSeedKey);

    // What was saved is what comes back (the idea's answers; counts of what stayed behind are about the new file).
    const back = await readIdea(target.prisma, placed.ventureId);
    expect(back.idea).toEqual(content.idea);
    expect(back.leftOut).toEqual({ links: 0, expenseRecords: 0, receipts: 0, watchedBusinesses: 0 });

    // The app's own readers see it: the card on Your futures, and the sentence on it.
    const [card] = await listVentures(target.prisma);
    expect(card.name).toBe(content.idea.venture.name);
    expect(card.id).toBe(placed.ventureId);
    expect(await firstWordsOf(target.prisma, placed.ventureId)).toEqual({ text: `sentence ${MINE}`, saidAt: "2026-08-30" });

    // Exact where a rounded number would show.
    const figures = await target.prisma.figure.findMany({ where: { ventureId: placed.ventureId }, orderBy: { amountCents: "asc" } });
    expect(figures.map((f) => f.amountCents)).toEqual([123_456n, 9_007_199_254_740_993n]);
    expect(await findIdeaHere(target.prisma, content)).toEqual({ ventureId: placed.ventureId });
  });

  it("makes new rows with new ids: the file's own are never reused", async () => {
    const target = await emptyDb("ids");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    const placed = await placeIdea(target.prisma, content, { as: "same" });
    expect(JSON.stringify(content)).not.toContain(ids.a);
    expect(placed.ventureId).not.toBe(ids.a);
  });

  it("as a second idea: new rows and a new map key, and the idea already here is exactly as it was", async () => {
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    const before = await readIdea(source.prisma, ids.a);
    expect(await findIdeaHere(source.prisma, content)).toEqual({ ventureId: ids.a });
    const second = await placeIdea(source.prisma, content, { as: "second" });
    expect(second.ventureId).not.toBe(ids.a);
    expect(second.scenarioSeedKey).not.toBe(content.idea.scenarioSeedKey);
    expect(await readIdea(source.prisma, ids.a)).toEqual(before);
    const copy = await readIdea(source.prisma, second.ventureId);
    expect({ ...copy.idea, scenarioSeedKey: null }).toEqual({ ...content.idea, scenarioSeedKey: null });
    // Its own sentence: the first one stays tied to the first idea.
    expect(await source.prisma.personStatement.count({ where: { text: `sentence ${MINE}` } })).toBe(2);
    await source.prisma.venture.delete({ where: { id: second.ventureId } });
  });

  it("as the same idea, refuses when one with that map key is still here, and writes nothing", async () => {
    const target = await emptyDb("twice");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    await placeIdea(target.prisma, content, { as: "same" });
    const counts = async () => [await target.prisma.venture.count(), await target.prisma.figure.count(), await target.prisma.personStatement.count(), await target.prisma.stepProgress.count()];
    const before = await counts();
    await expect(placeIdea(target.prisma, content, { as: "same" })).rejects.toBeInstanceOf(IdeaAlreadyHere);
    expect(await counts()).toEqual(before);
  });

  it("is one step: when something fails part-way, nothing is written", async () => {
    const target = await emptyDb("atomic");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    const real = target.prisma.$transaction.bind(target.prisma) as (fn: (tx: any) => Promise<unknown>, options?: unknown) => Promise<unknown>;
    // The statement comes last; make it fail after the idea's rows were written.
    const spy = vi.spyOn(target.prisma, "$transaction").mockImplementation(((fn: (tx: any) => Promise<unknown>, options?: unknown) =>
      real(
        (tx) =>
          fn(
            new Proxy(tx, {
              get: (t, key) =>
                key === "personStatement"
                  ? new Proxy(t.personStatement, { get: (s, m) => (m === "create" || m === "findFirst" ? () => Promise.reject(new Error("the disk filled up")) : s[m]) })
                  : t[key],
            }),
          ),
        options,
      )) as never);
    await expect(placeIdea(target.prisma, content, { as: "same" })).rejects.toThrow("the disk filled up");
    spy.mockRestore();
    expect(await target.prisma.venture.count()).toBe(0);
    expect(await target.prisma.figure.count()).toBe(0);
    expect(await target.prisma.stepProgress.count()).toBe(0);
    expect(await target.prisma.watchedBusiness.count()).toBe(0);
    expect(await target.prisma.scenarioState.count()).toBe(0);
  });

  it("refuses an idea whose type or place isn't one DotAmi knows, and writes nothing", async () => {
    const target = await emptyDb("enum");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    for (const bad of [{ type: "NOT_A_TYPE" }, { province: "ZZ" }, { stage: "ABANDONED" }, { employmentStatus: "KING" }]) {
      const changed = { ...content, idea: { ...content.idea, venture: { ...content.idea.venture, ...bad } } };
      await expect(placeIdea(target.prisma, changed, { as: "same" }), JSON.stringify(bad)).rejects.toMatchObject({ kind: "content-not-allowed" });
    }
    expect(await target.prisma.venture.count()).toBe(0);
  });

  it("ties the sentence Delete left behind back to the idea, instead of adding it twice, changing no word or day", async () => {
    const target = await emptyDb("sentence");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    const placed = await placeIdea(target.prisma, content, { as: "same" });
    const [original] = await target.prisma.personStatement.findMany({ where: { ventureId: placed.ventureId } });
    // Delete the idea by itself (pull request 1): the sentence stays among the statements, tied to no idea.
    await deleteIdea(target.prisma, placed.ventureId, { seen: await countIdeaHoldings(target.prisma, placed.ventureId) });
    const [orphan] = await target.prisma.personStatement.findMany();
    expect(orphan.ventureId).toBeNull();
    // Open the file again.
    const again = await placeIdea(target.prisma, content, { as: "same" });
    const statements = await target.prisma.personStatement.findMany();
    expect(statements).toHaveLength(1);
    expect(statements[0].id).toBe(original.id);
    expect(statements[0].ventureId).toBe(again.ventureId);
    expect(statements[0].text).toBe(original.text);
    expect(statements[0].saidAt.toISOString()).toBe(original.saidAt.toISOString());
    expect(statements[0].createdAt.toISOString()).toBe(original.createdAt.toISOString());
  });

  it("adds the sentence for the idea even when the person has none of their own yet, once", async () => {
    const target = await emptyDb("fresh-sentence");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    await placeIdea(target.prisma, content, { as: "same" });
    expect(await target.prisma.personStatement.count()).toBe(1);
  });

  it("brings in no statement that isn't the idea's: the person's own words stay where they are", async () => {
    const target = await emptyDb("only-sentence");
    const { content } = readIdeaFile(file, { passphrase: PASSPHRASE });
    await placeIdea(target.prisma, content, { as: "same" });
    const everything = JSON.stringify(await target.prisma.personStatement.findMany());
    expect(everything).not.toContain(OTHER);
  });
});

describe("the layout page and the code agree", () => {
  it("names the same lock, the same first line and the same ending as the code", () => {
    const page = readFileSync(path.join(process.cwd(), "docs", "architecture", "idea-files.md"), "utf8");
    expect(page).toContain("DOTAMI-IDEA");
    expect(page).toContain(`.${IDEA_FILE_EXTENSION}`);
    expect(page).toContain("N 131072, r 8, p 1");
  });

  it("is reached by nothing yet: no screen, route or menu names an idea file", () => {
    // Pull request 2 is the layout and the code under it. A pull request that wires Save or Open changes this test on purpose.
    const reach = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "node_modules" || e.name.startsWith(".") ? [] : reach(full);
        return /\.(tsx?|mjs|cjs|js)$/.test(e.name) ? [full] : [];
      });
    const here = (folderName: string) => reach(path.join(process.cwd(), folderName));
    const callers = [...here("app"), ...here("components"), ...here("desktop"), ...here("lib")].filter((f) => {
      const norm = f.replace(/\\/g, "/");
      if (norm.endsWith("desktop/idea-file.mjs") || norm.includes("/lib/idea-file/")) return false;
      return /idea-file/.test(readFileSync(f, "utf8"));
    });
    expect(callers.map((f) => path.relative(process.cwd(), f).replace(/\\/g, "/"))).toEqual([]);
  });
});
