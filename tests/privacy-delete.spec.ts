/**
 * [8d] The Delete menu on /your-data: what each tick-box takes, that the database really loses
 * it, and that the deleted words are gone from the file's bytes, not just hidden.
 *
 * Runs on throwaway migrated SQLite files (the same setup as tests/privacy-holdings.spec.ts) and
 * through Prisma, because the wipe has to be proven with the database library the app really uses.
 */
import { type ChildProcessWithoutNullStreams, execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";

import type { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { __resetRateLimitStateForTests } from "@/lib/api/rate-limit";
import { createDatabaseClient } from "@/lib/db/client";
import { ensureVentureFromScenario } from "@/lib/db/ensure-venture-from-scenario";
import { recordRetentionV2026 } from "@/lib/engines/compliance/v2026";
import { chooseRoad } from "@/lib/futures/future";
import { agreeToPersonFigures, proposeIncomeWanted } from "@/lib/futures/person-figures";
import { addWatched } from "@/lib/landscape/watched";
import { markSkill } from "@/lib/futures/skill-marks";
import { setStepProgress } from "@/lib/futures/step-progress";
import { addTypedStatement } from "@/lib/person/statements";
import {
  DeleteInputError,
  SAFETY_COPIES_KEY,
  SET_ASIDE_RECEIPTS_KEY,
  affectedKeys,
  affectedTables,
  countKeptLinks,
  deleteData,
  finishWipe,
  keptLinks,
  pickKinds,
  wipeFreeSpace,
} from "@/lib/privacy/delete";
import { IdeaNotFoundError, countIdeaHoldings, deleteIdea } from "@/lib/privacy/delete-idea";
import { DELETE_MENU, KEPT_BY_DELETE, NOT_CLEARED_BY_DELETE, SET_ASIDE_RECEIPTS_WARNING, TABLES, keptLinkKey } from "@/lib/privacy/inventory";
import { readSetting, writeSetting } from "@/lib/settings/store";
import { readWipePending, wipePendingFile, writeWipePending } from "../desktop/wipe-pending.mjs";
import { openDatabase } from "../desktop/sqlite.mjs";
import { inventedRoad, inventedSkillItems } from "./helpers/invented-road";
import { encryptInPlace } from "./helpers/migrated-db";
import { demoScenarios } from "../prisma/seed-data";

// Each database test migrates its own file (1.5-5 s on this machine, more on a busy runner), and
// the locked-wipe tests wait out SQLite's 5-second busy timeout on purpose; vitest's 5-second
// default made the suite fail at random.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const root = mkdtempSync(path.join(tmpdir(), "dotami-delete-"));
const prismaCli = path.join(process.cwd(), "node_modules", "prisma", "build", "index.js");
const clients: PrismaClient[] = [];
/** Lock-holding processes (startLocker) not yet finished; afterAll ends any a failed test left running. */
const openLockers = new Set<ChildProcessWithoutNullStreams>();

/** A migrated, empty database in its own folder. */
function makeDb(name: string) {
  const folder = path.join(root, name);
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, "dotami.db");
  const url = `file:${file.replace(/\\/g, "/")}`;
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url, CHECKPOINT_DISABLE: "1" },
    stdio: "pipe",
  });
  const prisma = createDatabaseClient({ url });
  clients.push(prisma);
  return { folder, file, url, prisma };
}

/** A marker no real data would contain, so finding it in the bytes can only mean the deleted row. */
const MARKER = "zq-delete-marker-7731";

/** Two ideas with something in every table, each holding the marker where the person's words go. */
async function seed(prisma: PrismaClient) {
  const a = (await ensureVentureFromScenario(prisma, demoScenarios[0])).ventureId;
  const b = (await ensureVentureFromScenario(prisma, demoScenarios[1])).ventureId;
  await prisma.venture.update({ where: { id: a }, data: { notes: `note ${MARKER}` } });
  await prisma.ventureLink.create({ data: { fromId: a, toId: b, kind: "RELATED", note: `link ${MARKER}` } });
  // ensureVentureFromScenario saves each idea's map progress too, so ScenarioState has a row per idea.
  await addTypedStatement(prisma, { text: `statement ${MARKER}`, saidAt: "2026-09-01" });
  await addTypedStatement(prisma, { text: "a second statement", saidAt: "2026-09-02" });
  await writeSetting(prisma, "figure-reminders", { cadences: ["yearly"], ideaIds: [a] });
  // [8g] A bank account in use and one taken back. Nothing links to them, so no idea takes them along.
  await prisma.sourceAccount.create({ data: { name: "Business chequing", allowance: "always", agreedAt: new Date("2026-09-01T00:00:00Z") } });
  await prisma.sourceAccount.create({
    data: { name: "Visa ending 1234", allowance: "once", agreedAt: new Date("2026-09-02T00:00:00Z"), retiredAt: new Date("2026-09-03T00:00:00Z") },
  });
  // 2026-10-17: a business the person is watching for the first idea. Its note can name another person (an
  // owner trading under their own name), so it holds the marker and has to leave the file's bytes too.
  await addWatched(prisma, a, {
    nameAsTyped: `watched ${MARKER}`,
    url: "https://example.com/",
    note: `watched note ${MARKER}`,
    adLinks: [{ url: "https://example.com/ad", seenOn: "2026-09-01" }],
  });
  for (const ventureId of [a, b]) {
    await prisma.figure.create({
      data: {
        ventureId,
        kind: "gross-revenue",
        periodStart: new Date("2026-08-01T00:00:00Z"),
        periodEnd: new Date("2026-08-31T00:00:00Z"),
        amountCents: BigInt(123_456),
        sourceKind: "file",
        sourceLabel: `sales ${MARKER}.xlsx`,
      },
    });
    await prisma.expense.create({
      data: {
        ventureId,
        date: new Date("2026-08-15T00:00:00Z"),
        amountCents: BigInt(4_599),
        paidTo: `seller ${MARKER}`,
        whatFor: "printer paper",
        sourceKind: "typed",
        sourceLabel: "typed by you",
      },
    });
  }
  return { a, b };
}

const ALL_MODELS = TABLES.map((t) => t.model);

async function countAll(prisma: PrismaClient): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const m of ALL_MODELS) {
    out[m] = await (prisma as unknown as Record<string, { count(): Promise<number> }>)[
      m.charAt(0).toLowerCase() + m.slice(1)
    ].count();
  }
  return out;
}

/**
 * What the page would send: the counts of every table the ticked kinds touch, as they stand, and
 * how many rows each kept link holds (an expense record's idea, when ideas are ticked), and the
 * number of safety copies when that box is ticked (`copies`, as the page counted them), with the receipt
 * folders set aside in the backups folder (`folders`).
 */
async function seenFor(prisma: PrismaClient, kinds: string[], copies = 0, folders = 0): Promise<Record<string, number>> {
  const all = await countAll(prisma);
  const entries = pickKinds(kinds);
  const folderCount = (m: string) => (m === SAFETY_COPIES_KEY ? copies : m === SET_ASIDE_RECEIPTS_KEY ? folders : all[m]);
  return {
    ...Object.fromEntries(affectedKeys(entries).map((m) => [m, folderCount(m)])),
    ...(await countKeptLinks(prisma, keptLinks(entries))),
  };
}

/** One expense record attached to no idea, as the Expenses page keeps one ("not attached yet"). */
async function unattachedExpense(prisma: PrismaClient) {
  return prisma.expense.create({
    data: {
      ventureId: null,
      date: new Date("2026-08-20T00:00:00Z"),
      amountCents: BigInt(1_250),
      paidTo: "Example Cafe",
      whatFor: "client coffee",
      sourceKind: "typed",
      sourceLabel: "typed by you",
    },
  });
}

/**
 * Every file in the data file's folder, and in the folders beside it (backups/), that holds the
 * marker: the data file, any journal, a safety copy. Paths are relative, with "/".
 */
function markerOnDisk(folder: string, prefix = "", marker = MARKER): string[] {
  const needle = Buffer.from(marker, "utf8");
  return readdirSync(folder, { withFileTypes: true }).flatMap((item) => {
    const full = path.join(folder, item.name);
    if (item.isDirectory()) return markerOnDisk(full, `${prefix}${item.name}/`, marker);
    return readFileSync(full).includes(needle) ? [`${prefix}${item.name}`] : [];
  });
}

/**
 * A safety copy as the desktop app makes one (VACUUM INTO, as desktop/backup.mjs's restore does),
 * so it holds whatever the data file holds right now: the marker, after seed().
 */
async function makeSafetyCopy(prisma: PrismaClient, file: string, name = "dotami-before-restore-1760000000000.db") {
  const dir = path.join(path.dirname(file), "backups");
  mkdirSync(dir, { recursive: true });
  const copy = path.join(dir, name);
  await prisma.$executeRawUnsafe(`VACUUM INTO '${copy.replace(/'/g, "''")}'`);
  return copy;
}

afterAll(async () => {
  for (const c of clients) await c.$disconnect();
  // A lock a failed test never released: ending the process rolls its transaction back. Wait for
  // it to exit, so Windows lets go of the file before the folder is removed.
  await Promise.all([...openLockers].map((l) => new Promise((done) => (l.once("exit", done), l.kill()))));
  rmSync(root, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------------------------

describe("the Delete menu covers every table, and says what goes with each", () => {
  const schema = readFileSync(path.join(process.cwd(), "prisma", "schema.prisma"), "utf8");

  /** One link in the schema: `child.field` points at `parent`, optional or not, and what deleting the parent does. */
  interface Relation {
    child: string;
    parent: string;
    field: string;
    optional: boolean;
    onDelete: string | null;
  }

  /** Every link that holds a key (the side with `fields: [...]`), read from the schema text. */
  function relations(): Relation[] {
    const out: Relation[] = [];
    for (const m of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      for (const line of m[2].split("\n")) {
        const rel = line.match(/^\s*\w+\s+(\w+)(\??)\s+@relation\(([^)]*)\)/);
        const field = rel?.[3].match(/fields:\s*\[(\w+)\]/);
        if (!rel || !field) continue;
        out.push({ child: m[1], parent: rel[1], field: field[1], optional: rel[2] === "?", onDelete: rel[3].match(/onDelete:\s*(\w+)/)?.[1] ?? null });
      }
    }
    return out;
  }

  /** model -> the models it points at with onDelete: Cascade. */
  function cascadeParents(): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const m of schema.matchAll(/^model\s+(\w+)\s*\{/gm)) out.set(m[1], []);
    for (const r of relations()) if (r.onDelete === "Cascade") out.get(r.child)!.push(r.parent);
    return out;
  }

  it("reads the schema's links (a guard against the parse silently finding nothing)", () => {
    expect(cascadeParents().get("Figure")).toEqual(["Venture"]);
    expect(relations().find((r) => r.child === "Expense" && r.field === "ventureId")).toEqual({
      child: "Expense",
      parent: "Venture",
      field: "ventureId",
      optional: true,
      onDelete: "SetNull",
    });
  });

  it("names, for each box, the records it keeps with their link cleared (onDelete: SetNull)", () => {
    // The maintainer's decision (2026-10-08): deleting ideas keeps their expense records, "not
    // attached yet". The menu has to say so, with a count, so every such link must be listed.
    const all = relations();
    for (const entry of DELETE_MENU) {
      const gone = [...entry.tables, ...entry.alsoDeletes];
      const expected = all
        .filter((r) => r.onDelete === "SetNull" && gone.includes(r.parent) && !gone.includes(r.child))
        .map((r) => keptLinkKey({ model: r.child, field: r.field }))
        .sort();
      expect(entry.keeps.map(keptLinkKey).sort(), `${entry.id}: keeps`).toEqual(expected);
      for (const k of entry.keeps) expect(k.becomes.trim()).not.toBe("");
    }
    // 2026-10-11: the sentence typed on the front door is a statement linked to its idea; deleting the
    // idea keeps it among the person's statements, tied to no idea.
    expect(DELETE_MENU.find((e) => e.id === "ideas")!.keeps.map(keptLinkKey)).toEqual(["Expense.ventureId", "PersonStatement.ventureId"]);
  });

  it("the menu in the window works out the kept links with the server's own code, not a copy", () => {
    // The warning's number comes from the window and the server checks it; two copies of the rule
    // could drift and show one number while checking another. Both import lib/privacy/kept-links,
    // which loads nothing at run time, so the window doesn't bundle the inventory to get it.
    const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
    const menu = read("components/your-data/delete-menu.tsx");
    expect(menu).toMatch(/import \{[^}]*\bkeptLinkKey, keptLinks\b[^}]*\} from "@\/lib\/privacy\/kept-links";/);
    // [8i] So are the safety-copies box's counts (its copies and the set-aside receipt folders).
    expect(menu).toMatch(/import \{[^}]*\bfolderKeys\b[^}]*\} from "@\/lib\/privacy\/kept-links";/);
    expect(read("lib/privacy/delete.ts")).toMatch(/import \{[^}]*\bfolderKeys\b[^}]*\} from "\.\/kept-links";/);
    // No loop of its own over a box's keeps (the copy this replaced did `for (const k of e.keeps)`).
    expect(menu).not.toMatch(/function keptLinksOf|of e\.keeps\)/);
    expect(read("lib/privacy/delete.ts")).toMatch(/from "\.\/kept-links";/);
    const shared = read("lib/privacy/kept-links.ts");
    const imports = shared.split("\n").filter((l) => /^import /.test(l));
    expect(imports.length).toBeGreaterThan(0);
    for (const l of imports) expect(l, "kept-links must load nothing at run time").toMatch(/^import type /);
  });

  it("empties every table a box goes with completely, so the whole-table counts it shows are true", () => {
    // A table goes completely with a box only when each of its rows MUST point (a required link,
    // onDelete: Cascade) at a table the box empties. An optional link would leave the rows that
    // point nowhere, and the menu would count them as deleted when they are not.
    const all = relations();
    for (const entry of DELETE_MENU) {
      const gone = [...entry.tables, ...entry.alsoDeletes];
      for (const model of entry.alsoDeletes) {
        const whole = all.some((r) => r.child === model && r.onDelete === "Cascade" && !r.optional && gone.includes(r.parent));
        expect(whole, `${entry.id}: ${model} isn't emptied completely; list it in keeps or give it a box of its own`).toBe(true);
      }
    }
  });

  it("reaches every table from a tick-box (its own, or one it goes with), or keeps it on purpose", () => {
    const own = DELETE_MENU.flatMap((e) => e.tables);
    const goesWith = DELETE_MENU.flatMap((e) => e.alsoDeletes);
    const kept = KEPT_BY_DELETE.map((k) => k.model);
    for (const model of ALL_MODELS) {
      const reached = own.includes(model) || goesWith.includes(model);
      expect(reached !== kept.includes(model), `${model}: add it to DELETE_MENU or KEPT_BY_DELETE in lib/privacy/inventory.ts`).toBe(true);
      // One box per table: two boxes emptying the same table would say two different things about it.
      expect(own.filter((m) => m === model).length, `${model} is on more than one box`).toBeLessThanOrEqual(1);
    }
    for (const model of [...own, ...goesWith, ...kept]) expect(ALL_MODELS).toContain(model);
  });

  it("names, for each box, exactly the tables the database empties along with it", () => {
    const parents = cascadeParents();
    for (const entry of DELETE_MENU) {
      // Everything that cascades from these tables, followed down (a child's child goes too).
      const expected = new Set<string>();
      let frontier = [...entry.tables];
      while (frontier.length > 0) {
        const next: string[] = [];
        for (const [child, ps] of parents) {
          if (ps.some((p) => frontier.includes(p)) && !expected.has(child) && !entry.tables.includes(child)) {
            expected.add(child);
            next.push(child);
          }
        }
        frontier = next;
      }
      expect([...entry.alsoDeletes].sort(), `${entry.id}: alsoDeletes`).toEqual([...expected].sort());
    }
  });

  it("phase 1 storage (2026-10-11): step progress goes with ideas; skill marks and the income target each have a box", () => {
    // Step progress belongs to a future, so the database deletes it with one.
    expect(DELETE_MENU.find((e) => e.id === "ideas")!.alsoDeletes).toContain("StepProgress");
    // Skill marks and the income target belong to the person: deleting ideas leaves them, so each has its own box.
    const marks = DELETE_MENU.find((e) => e.id === "skill-marks")!;
    expect(marks).toMatchObject({ tables: ["SkillMark"], alsoDeletes: [], built: true });
    const income = DELETE_MENU.find((e) => e.id === "income-wanted")!;
    expect(income).toMatchObject({ tables: ["PersonFigure"], alsoDeletes: [], built: true });
    for (const box of [marks, income]) expect(box.goesWithIt).toMatch(/your ideas stay/i);
  });

  it("businesses you're watching (2026-10-17): deleted with their idea, or on their own from their own box", () => {
    // Each list belongs to one idea (onDelete: Cascade), so Delete's ideas box takes every list with it.
    expect(DELETE_MENU.find((e) => e.id === "ideas")!.alsoDeletes).toContain("WatchedBusiness");
    const watched = DELETE_MENU.find((e) => e.id === "watched-businesses")!;
    expect(watched).toMatchObject({ tables: ["WatchedBusiness"], alsoDeletes: [], keeps: [], built: true });
    expect(watched.goesWithIt).toMatch(/your ideas stay/i);
    // The page says the list can name other people: a business can be one person trading under their own name.
    const entry = TABLES.find((t) => t.model === "WatchedBusiness")!;
    expect(entry.aboutOthers).toMatch(/owner/);
    expect(entry.holds).toMatch(/stay on this computer|Leaves the computer: no/i);
    expect(entry.removedBy).toMatch(/deleted with the idea|Deleting your ideas/i);
  });

  it("the screen specs keep up: delete-menu.md lists every box in the menu's order, and _index.md names each card that is about other people", () => {
    // CLAUDE.md: "Change the control, change the file, same commit." A box added to DELETE_MENU without its
    // entry in the spec was missed once (#178), so the spec's list of boxes is read back here.
    const straight = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    const menuSpec = straight(readFileSync(path.join(process.cwd(), "docs/ui-spec/your-data/delete-menu.md"), "utf8"));
    // The boxes are the bold items of the menu's list (three-space indent, under "2. **The menu**").
    const listed = [...menuSpec.matchAll(/^ {3}- \*\*(.+?)\*\*/gm)].map((m) => m[1]);
    expect(listed).toEqual(DELETE_MENU.map((e) => straight(e.label)));

    // A card that can hold something about other people draws an "About other people" line; the page's spec
    // names the card and the line.
    const pageSpec = straight(readFileSync(path.join(process.cwd(), "docs/ui-spec/your-data/_index.md"), "utf8"));
    const aboutOthers = TABLES.filter((t) => t.aboutOthers);
    expect(aboutOthers.length).toBeGreaterThan(0);
    expect(pageSpec).toContain("About other people");
    for (const t of aboutOthers) expect(pageSpec).toContain(`"${straight(t.name)}"`);
  });

  it("says what goes with each box and has a Learn more for it; a box not built yet deletes nothing", () => {
    for (const e of DELETE_MENU) {
      expect(e.label.trim()).not.toBe("");
      expect(e.goesWithIt.trim()).not.toBe("");
      expect(e.learnMore.trim()).not.toBe("");
      if (!e.built) expect(e.tables).toEqual([]);
    }
    // The ideas box names what it takes with it, in words: the maintainer's example.
    const ideas = DELETE_MENU.find((e) => e.id === "ideas")!;
    expect(ideas.goesWithIt).toMatch(/figure/);
    expect(ideas.goesWithIt).toMatch(/map progress/);
    // Expense records are named too, as what STAYS (the maintainer's decision of 2026-10-08), and the
    // Learn more says where they are kept and how to delete them. It never says they belong to an idea.
    expect(ideas.goesWithIt).toMatch(/expense records stay/i);
    expect(ideas.goesWithIt).toMatch(/not attached yet/);
    expect(ideas.learnMore).toMatch(/not attached yet/);
    expect(ideas.learnMore).toMatch(/data file on this computer/);
    expect(ideas.learnMore).toMatch(/Your expense records/);
    // The kept count covers turned-down records too (the database clears every record's idea), but
    // the Expenses page lists none of them, so the warning and the Learn more both say so.
    for (const said of [ideas.keeps[0].whereAndHow, ideas.learnMore]) {
      expect(said).toMatch(/lists the ones you haven't turned down/);
      expect(said).toMatch(/Records you turned down are kept and counted too, but no list shows them/);
    }
    for (const e of DELETE_MENU) expect(`${e.goesWithIt} ${e.learnMore}`).not.toMatch(/expense records? (always )?belongs? to an idea/i);
    // The expense records box counts every record, attached or not, and says so.
    const expenses = DELETE_MENU.find((e) => e.id === "expenses")!;
    expect(expenses.learnMore).not.toMatch(/on every idea/);
    expect(expenses.goesWithIt).toMatch(/attached to an idea or not/);
    // Statements go all at once, never one by one, and the box says so.
    expect(DELETE_MENU.find((e) => e.id === "statements")!.goesWithIt).toMatch(/all of them go at once/i);
    // Remembered columns has a place on the menu but isn't built.
    expect(DELETE_MENU.find((e) => e.id === "remembered-columns")!.built).toBe(false);
  });

  it("says plainly what it can't reach: the window's own storage, the log, the disk", () => {
    const names = NOT_CLEARED_BY_DELETE.map((n) => n.name);
    // Since the desktop app's address stopped changing (2026-10-17, desktop/app-port.mjs) what the window keeps
    // is read again at every launch, so it is said as kept and offered back, with how to remove it (a review).
    expect(names).not.toContain("What the window stored in earlier launches");
    const window = NOT_CLEARED_BY_DELETE.find((n) => n.name === "What this window keeps in its own storage")!.why;
    expect(window).toMatch(/^Not cleared\. /);
    expect(window).toMatch(/offered back/);
    expect(window).toMatch(/from one launch to the next/);
    expect(window).toMatch(/close DotAmi and delete the “Local Storage” folder in the data folder/);
    expect(window).toMatch(/clear this site's data/);
    expect(names).toContain("The log");
    expect(names).toContain("The disk under the data file");
    // The safety copies have their own box now, so they are no longer on this list.
    expect(names).not.toContain("Safety copies in the backups folder");
    // [8i] Nor the receipt folders set aside there: the same box clears them since 2026-10-10.
    expect(names).not.toContain("Receipts folders moved into the backups folder");
    expect(NOT_CLEARED_BY_DELETE.map((n) => n.why).join(" ")).not.toMatch(/receipts-before-restore|receipts-locked/);
    // What it still leaves there is said: the key files set aside on their own.
    expect(NOT_CLEARED_BY_DELETE.find((n) => n.name === "Key files set aside in the backups folder")!.why).toMatch(/receipts-key-unreadable-/);
    // [8i] What a lost key's restore or Start fresh sets aside is never deleted by DotAmi, and the list says so by name.
    const setAside = NOT_CLEARED_BY_DELETE.find((n) => n.name === "The locked data file and key files set aside in the backups folder")!.why;
    for (const name of ["dotami-locked-", "database-key-unreadable-", "receipts-before-start-fresh-"]) expect(setAside).toContain(name);
    // The Settings box says it forgets a "Never" about encrypting the data file.
    expect(DELETE_MENU.find((e) => e.id === "settings")!.goesWithIt).toMatch(/“Never” answer about encrypting the data file/);
  });

  it("has a box for the safety copies in the backups folder, warning that only a backup saved elsewhere could bring anything back", () => {
    const box = DELETE_MENU.find((e) => e.id === "backups")!;
    expect(box.label).toBe("Safety copies in the backups folder");
    expect(box.built).toBe(true);
    expect(box.folder).toBe("backups");
    // Files, not rows: no table of its own, and nothing the database takes with it.
    expect(box.tables).toEqual([]);
    expect(box.alsoDeletes).toEqual([]);
    expect(box.goesWithIt).toMatch(/only a backup you saved somewhere else could bring anything back/);
    expect(box.learnMore).toMatch(/anything else you put in that folder stays/);
    // [8i] It clears the receipt folders set aside there too, naming both kinds, and says what is lost.
    expect(box.goesWithIt).toMatch(/receipt folders set aside/);
    expect(box.learnMore).toMatch(/receipts-locked-/);
    expect(box.learnMore).toMatch(/receipts-before-restore-/);
    expect(SET_ASIDE_RECEIPTS_WARNING).toMatch(/receipts-locked-… \(receipts Start a new key set aside, with the old key file\)/);
    expect(SET_ASIDE_RECEIPTS_WARNING).toMatch(/receipts-before-restore-… \(the receipts folder as it was before a restore\)/);
    expect(SET_ASIDE_RECEIPTS_WARNING).toMatch(/can never be opened, even if the old key comes back/);
  });

  it("cites the CRA's record-keeping page, dated, with the six years as a typed field", () => {
    expect(recordRetentionV2026.retentionYears).toBe(6);
    expect(recordRetentionV2026.citations).toHaveLength(1);
    const [c] = recordRetentionV2026.citations;
    expect(c.authority).toBe("CRA");
    expect(c.url).toMatch(/^https:\/\/www\.canada\.ca\/en\/revenue-agency\//);
    expect(c.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("pickKinds", () => {
  it("refuses nothing ticked, an unknown kind and one DotAmi doesn't keep yet", () => {
    expect(() => pickKinds([])).toThrow(DeleteInputError);
    expect(() => pickKinds(undefined)).toThrow(DeleteInputError);
    expect(() => pickKinds(["everything"])).toThrow(DeleteInputError);
    expect(() => pickKinds([42])).toThrow(DeleteInputError);
    expect(() => pickKinds(["remembered-columns"])).toThrow(/nothing to delete/);
  });

  it("returns the boxes in the menu's order, once each", () => {
    expect(pickKinds(["settings", "ideas", "settings"]).map((e) => e.id)).toEqual(["ideas", "settings"]);
  });
});

describe("deleteData", () => {
  it("deletes the statements, all of them, and nothing else", async () => {
    const { prisma } = makeDb("statements");
    await seed(prisma);
    const before = await countAll(prisma);
    expect(before.PersonStatement).toBe(2);

    const result = await deleteData(prisma, { kinds: ["statements"], seen: await seenFor(prisma, ["statements"]) });
    expect(result).toEqual({ status: "deleted", deleted: { PersonStatement: 2 }, left: { PersonStatement: 0 }, wiped: true });
    expect(await countAll(prisma)).toEqual({ ...before, PersonStatement: 0 });
  });

  it("phase 1 storage with real rows: ideas take their step progress; skill marks and the income target go only with their own boxes", async () => {
    const { prisma, file } = makeDb("cockpit-rows");
    const { a, b } = await seed(prisma);
    const catalog = { roads: [inventedRoad()], skillItems: inventedSkillItems };
    for (const ventureId of [a, b]) await chooseRoad(prisma, ventureId, "road-invented-test-only", catalog);
    await setStepProgress(prisma, a, { roadId: "road-invented-test-only", stepId: "step-invented-train", status: "done" }, catalog);
    await markSkill(prisma, { ownLabel: `skill ${MARKER}`, mark: "learning" });
    await markSkill(prisma, { skillItemId: "skill-invented-ticket", mark: "have" }, catalog);
    const [income] = await proposeIncomeWanted(prisma, { amountCents: 7_000_000 });
    await agreeToPersonFigures(prisma, [income.id]);
    await proposeIncomeWanted(prisma, { amountCents: 8_000_000 });
    expect(await countAll(prisma)).toMatchObject({ StepProgress: 1, SkillMark: 2, PersonFigure: 2 });

    // Ideas: the step progress goes with them; the person's marks and income target stay.
    let result = await deleteData(prisma, { kinds: ["ideas"], seen: await seenFor(prisma, ["ideas"]) });
    expect(result).toMatchObject({ status: "deleted", deleted: { StepProgress: 1 }, left: { StepProgress: 0 } });
    expect(await countAll(prisma)).toMatchObject({ Venture: 0, StepProgress: 0, SkillMark: 2, PersonFigure: 2 });

    // Each of the person's own boxes takes its whole table and nothing else.
    result = await deleteData(prisma, { kinds: ["skill-marks"], seen: await seenFor(prisma, ["skill-marks"]) });
    expect(result).toMatchObject({ status: "deleted", deleted: { SkillMark: 2 }, left: { SkillMark: 0 } });
    expect(await countAll(prisma)).toMatchObject({ SkillMark: 0, PersonFigure: 2 });
    result = await deleteData(prisma, { kinds: ["income-wanted"], seen: await seenFor(prisma, ["income-wanted"]) });
    expect(result).toMatchObject({ status: "deleted", deleted: { PersonFigure: 2 }, left: { PersonFigure: 0 } });
    expect(await countAll(prisma)).toMatchObject({ PersonFigure: 0, PersonStatement: 2 });

    // The skill named in the person's words is gone from the file's bytes too.
    await prisma.$disconnect();
    expect(readFileSync(file).includes(Buffer.from(`skill ${MARKER}`))).toBe(false);
  });

  it("businesses you're watching with a real row: their own box takes the list and nothing else, and the note leaves the file's bytes", async () => {
    const { prisma, file } = makeDb("watched-rows");
    await seed(prisma);
    const before = await countAll(prisma);
    expect(before.WatchedBusiness).toBe(1);

    const seen = await seenFor(prisma, ["watched-businesses"]);
    expect(seen).toEqual({ WatchedBusiness: 1 });
    const result = await deleteData(prisma, { kinds: ["watched-businesses"], seen });
    expect(result).toEqual({ status: "deleted", deleted: { WatchedBusiness: 1 }, left: { WatchedBusiness: 0 }, wiped: true });
    // The ideas, and everything else, stay.
    expect(await countAll(prisma)).toEqual({ ...before, WatchedBusiness: 0 });

    // The person's note (which can name an owner) is gone from the file, while the other marked words, kept on
    // purpose here, are still there: so the search would have found the note had it stayed.
    await prisma.$disconnect();
    const bytes = readFileSync(file);
    expect(bytes.includes(Buffer.from(`watched note ${MARKER}`))).toBe(false);
    expect(bytes.includes(Buffer.from(`watched ${MARKER}`))).toBe(false);
    expect(bytes.includes(Buffer.from(`statement ${MARKER}`))).toBe(true);
  });

  it("deleting ideas takes their links, map progress and figures, keeps every expense record (not attached yet), and leaves statements and settings", async () => {
    // The case that made the counts wrong: 2 records attached to an idea and 1 not attached.
    const { prisma } = makeDb("ideas");
    const { a } = await seed(prisma);
    const loose = await unattachedExpense(prisma);
    // 2026-10-11: one statement is the sentence typed on the front door for the first idea.
    const firstWords = await prisma.personStatement.findFirstOrThrow({ where: { text: "a second statement" } });
    await prisma.personStatement.update({ where: { id: firstWords.id }, data: { ventureId: a } });
    const before = await countAll(prisma);
    for (const m of ["Venture", "VentureLink", "ScenarioState", "Figure"]) expect(before[m]).toBeGreaterThan(0);
    expect(before.Expense).toBe(3);

    // What the page shows and sends: whole-table counts for what goes, and how many records are attached.
    // The first idea's watched business goes with it (2026-10-17).
    const seen = { Venture: 2, VentureLink: 1, ScenarioState: 2, StepProgress: 0, WatchedBusiness: 1, Figure: 2, "Expense.ventureId": 2, "PersonStatement.ventureId": 1 };
    expect(await seenFor(prisma, ["ideas"])).toEqual(seen);
    const result = await deleteData(prisma, { kinds: ["ideas"], seen });
    expect(result).toEqual({
      status: "deleted",
      deleted: { Venture: 2, VentureLink: 1, ScenarioState: 2, StepProgress: 0, WatchedBusiness: 1, Figure: 2 },
      left: { Venture: 0, VentureLink: 0, ScenarioState: 0, StepProgress: 0, WatchedBusiness: 0, Figure: 0 },
      kept: { Expense: { unlinked: 2, total: 3 }, PersonStatement: { unlinked: 1, total: 2 } },
      wiped: true,
    });
    // The sentence is still one of the person's statements, word for word, tied to no idea.
    expect(await prisma.personStatement.findUniqueOrThrow({ where: { id: firstWords.id } })).toMatchObject({
      text: "a second statement",
      ventureId: null,
    });

    const after = await countAll(prisma);
    expect(after).toEqual({ ...before, Venture: 0, VentureLink: 0, ScenarioState: 0, WatchedBusiness: 0, Figure: 0 });
    expect(after.Expense).toBe(3);
    expect(await prisma.expense.count({ where: { ventureId: { not: null } } })).toBe(0);
    expect((await prisma.expense.findUniqueOrThrow({ where: { id: loose.id } })).paidTo).toBe("Example Cafe");
    expect(after.PersonStatement).toBe(2);
    expect(after.Setting).toBe(1);
  });

  it("counts a turned-down record on an idea among the ones kept, and it stays turned down", async () => {
    // The warning's "N stay" includes turned-down records; the Expenses page never lists them,
    // which is why the warning says so (lib/privacy/inventory.ts, the ideas entry's keeps).
    const { prisma } = makeDb("ideas-turned-down");
    await seed(prisma);
    const attached = await prisma.expense.findFirstOrThrow({ where: { ventureId: { not: null } } });
    await prisma.expense.update({ where: { id: attached.id }, data: { status: "discarded" } });

    const seen = await seenFor(prisma, ["ideas"]);
    expect(seen["Expense.ventureId"]).toBe(2);
    const result = await deleteData(prisma, { kinds: ["ideas"], seen });
    expect(result).toMatchObject({ status: "deleted", kept: { Expense: { unlinked: 2, total: 2 } } });
    const after = await prisma.expense.findUniqueOrThrow({ where: { id: attached.id } });
    expect(after.ventureId).toBeNull();
    expect(after.status).toBe("discarded");
  });

  it("ticking ideas and expense records together deletes every record, and keeps none", async () => {
    const { prisma } = makeDb("ideas-and-expenses");
    await seed(prisma);
    await unattachedExpense(prisma);
    const kinds = ["ideas", "expenses"];
    const seen = await seenFor(prisma, kinds);
    // The expense records are counted whole, once, and no "kept" count is asked for them. Their receipts
    // (none here) go with them. Statements aren't ticked, so the ones typed for an idea (none here,
    // 2026-10-11) are still counted as kept.
    expect(seen).toEqual({ Venture: 2, VentureLink: 1, ScenarioState: 2, StepProgress: 0, WatchedBusiness: 1, Figure: 2, Expense: 3, Receipt: 0, "PersonStatement.ventureId": 0 });
    const result = await deleteData(prisma, { kinds, seen });
    expect(result).toEqual({
      status: "deleted",
      deleted: { Venture: 2, VentureLink: 1, ScenarioState: 2, StepProgress: 0, WatchedBusiness: 1, Figure: 2, Expense: 3, Receipt: 0 },
      left: { Venture: 0, VentureLink: 0, ScenarioState: 0, StepProgress: 0, WatchedBusiness: 0, Figure: 0, Expense: 0, Receipt: 0 },
      kept: { PersonStatement: { unlinked: 0, total: 2 } },
      wiped: true,
    });
  });

  it("deletes nothing when a record was attached to an idea since the person looked, though the totals are the same", async () => {
    const { prisma } = makeDb("attached-since");
    const { a } = await seed(prisma);
    const loose = await unattachedExpense(prisma);
    const seen = await seenFor(prisma, ["ideas"]);
    expect(seen["Expense.ventureId"]).toBe(2);
    // The warning said 2 records stay; attaching a third between the look and the "yes" makes that untrue.
    await prisma.expense.update({ where: { id: loose.id }, data: { ventureId: a } });
    const before = await countAll(prisma);

    const result = await deleteData(prisma, { kinds: ["ideas"], seen });
    expect(result.status).toBe("changed");
    if (result.status === "changed") expect(result.counts["Expense.ventureId"]).toBe(3);
    expect(await countAll(prisma)).toEqual(before);
  });

  it("refuses an ideas delete that doesn't say how many expense records the person was told stay", async () => {
    const { prisma } = makeDb("kept-unseen");
    await seed(prisma);
    const { "Expense.ventureId": _told, ...withoutKept } = await seenFor(prisma, ["ideas"]);
    expect(_told).toBe(2);
    await expect(deleteData(prisma, { kinds: ["ideas"], seen: withoutKept })).rejects.toThrow(DeleteInputError);
    expect((await countAll(prisma)).Venture).toBe(2);
  });

  it("deletes figures and expense records on their own, and the ideas stay", async () => {
    const { prisma } = makeDb("figures");
    await seed(prisma);
    const before = await countAll(prisma);
    const result = await deleteData(prisma, { kinds: ["figures", "expenses"], seen: await seenFor(prisma, ["figures", "expenses"]) });
    expect(result.status).toBe("deleted");
    expect(await countAll(prisma)).toEqual({ ...before, Figure: 0, Expense: 0 });
  });

  it("deletes every bank and card account, the taken-back ones too, and leaves figures, ideas and settings", async () => {
    const { prisma, folder } = makeDb("bank-accounts");
    await seed(prisma);
    // The person's own words for an account, marked, so the wipe can be checked in the file's bytes.
    await prisma.sourceAccount.create({ data: { name: `Savings ${MARKER}`, allowance: "every", agreedAt: new Date("2026-09-04T00:00:00Z") } });
    const before = await countAll(prisma);
    expect(before.SourceAccount).toBe(3);

    const result = await deleteData(prisma, { kinds: ["bank-accounts"], seen: await seenFor(prisma, ["bank-accounts"]) });
    expect(result).toEqual({ status: "deleted", deleted: { SourceAccount: 3 }, left: { SourceAccount: 0 }, wiped: true });
    expect(await countAll(prisma)).toEqual({ ...before, SourceAccount: 0 });
    // Only the account's name carried the marker in this test's extra row; the seed's other marked
    // rows (notes, statements, figures) are still there, so look for the account's own words.
    await prisma.$disconnect();
    expect(readFileSync(path.join(folder, "dotami.db")).includes(Buffer.from(`Savings ${MARKER}`))).toBe(false);
  });

  it("deletes nothing when the counts changed since the person looked (an import or an agent added one)", async () => {
    const { prisma } = makeDb("changed");
    const { a } = await seed(prisma);
    const seen = await seenFor(prisma, ["ideas", "statements"]);
    // Something arrives between the page being read and the second "yes".
    await prisma.figure.create({
      data: {
        ventureId: a,
        kind: "gross-revenue",
        periodStart: new Date("2026-07-01T00:00:00Z"),
        periodEnd: new Date("2026-07-31T00:00:00Z"),
        amountCents: BigInt(1),
        sourceKind: "agent",
        sourceLabel: "an agent",
      },
    });
    const before = await countAll(prisma);

    const result = await deleteData(prisma, { kinds: ["ideas", "statements"], seen });
    expect(result.status).toBe("changed");
    if (result.status === "changed") expect(result.counts.Figure).toBe(seen.Figure + 1);
    expect(await countAll(prisma)).toEqual(before);
  });

  it("refuses a request that doesn't say what the person saw", async () => {
    const { prisma } = makeDb("unseen");
    await seed(prisma);
    await expect(deleteData(prisma, { kinds: ["statements"], seen: undefined })).rejects.toThrow(DeleteInputError);
    await expect(deleteData(prisma, { kinds: ["statements"], seen: { PersonStatement: "2" } })).rejects.toThrow(DeleteInputError);
    expect((await countAll(prisma)).PersonStatement).toBe(2);
  });

  it("deletes nothing at all when the database fails part-way (one transaction)", async () => {
    const { prisma } = makeDb("failure");
    await seed(prisma);
    // A real database failure on the second table: statements are emptied first, then settings refuses.
    await prisma.$executeRawUnsafe(`CREATE TRIGGER refuse_setting_delete BEFORE DELETE ON "Setting" BEGIN SELECT RAISE(ABORT, 'refused'); END;`);
    const before = await countAll(prisma);

    await expect(
      deleteData(prisma, { kinds: ["statements", "settings"], seen: await seenFor(prisma, ["statements", "settings"]) }),
    ).rejects.toThrow();
    expect(await countAll(prisma)).toEqual(before);
    expect(before.PersonStatement).toBe(2);
  });
});

describe("the deleted words are gone from the file, not just hidden", () => {
  it("shows the problem is real: a plain delete leaves the words in the file's bytes", async () => {
    const { prisma, folder } = makeDb("plain-delete");
    await seed(prisma);
    await prisma.personStatement.deleteMany();
    await prisma.figure.deleteMany();
    await prisma.expense.deleteMany();
    await prisma.ventureLink.deleteMany();
    await prisma.watchedBusiness.deleteMany();
    await prisma.venture.updateMany({ data: { notes: "" } });
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual(["dotami.db"]);
  });

  it("after Delete, the marker is nowhere in the data file or beside it, and the file has no free pages", async () => {
    const { prisma, folder } = makeDb("wiped");
    await seed(prisma);
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual(["dotami.db"]);

    // Expense records stay when ideas are deleted, so their box is ticked too: every marker goes.
    const kinds = ["ideas", "statements", "expenses"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds) });
    expect(result.status === "deleted" && result.wiped).toBe(true);
    const free = await prisma.$queryRawUnsafe<{ freelist_count: number | bigint }[]>("PRAGMA freelist_count");
    expect(Number(free[0].freelist_count)).toBe(0);
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual([]);
    expect(existsSync(path.join(folder, "dotami.db-journal"))).toBe(false);
  });
});

/**
 * [8i] On an encrypted data file the marker is never in the file's raw bytes, wiped or not, so the raw
 * scan above proves nothing there (docs/architecture/database-encryption.md § 5). The proof moves to the
 * decrypted page image: the file opened with its key and its whole image read (serialize(), every page,
 * free pages included), then searched.
 *
 * Found while building (2026-10-10): SQLite3 Multiple Ciphers turns SQLite's secure_delete on for every
 * encrypted connection, so an ordinary delete already overwrites the deleted words with zeros there. The
 * control therefore switches it off on purpose, to show the image check does see words a delete left.
 */
describe("on an encrypted data file, the deleted words are gone from the decrypted image ([8i])", () => {
  const KEY = Buffer.alloc(32, 0x2c);

  /** A migrated data file, encrypted with KEY, opened through DotAmi's client with the key, and seeded. */
  async function encryptedDb(name: string) {
    const { folder, file, url, prisma: plainClient } = makeDb(name);
    await plainClient.$disconnect();
    encryptInPlace(file, KEY);
    const prisma = createDatabaseClient({ url, key: KEY });
    clients.push(prisma);
    await seed(prisma);
    return { folder, file, prisma };
  }

  /** Whether the file's decrypted page image (every page, free ones too) holds the marker. */
  function imageHoldsMarker(file: string): boolean {
    const db = openDatabase(file, { key: KEY, readonly: true, fileMustExist: true });
    try {
      return db.serialize().includes(Buffer.from(MARKER, "utf8"));
    } finally {
      db.close();
    }
  }

  it("the raw scan is blind on an encrypted file: the marker isn't in its bytes even before any delete", async () => {
    const { folder, file, prisma } = await encryptedDb("encrypted-blind");
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual([]);
    expect(imageHoldsMarker(file)).toBe(true);
  });

  it("the control: a delete with secure_delete switched off leaves the words in the decrypted image", async () => {
    const { file, prisma } = await encryptedDb("encrypted-insecure-delete");
    await prisma.$disconnect();
    const db = openDatabase(file, { key: KEY, fileMustExist: true });
    try {
      // On by default for an encrypted file; off here, so the delete leaves the words where they were.
      expect(db.pragma("secure_delete", { simple: true })).toBe(1);
      db.pragma("secure_delete = OFF");
      db.prepare(`DELETE FROM "PersonStatement"`).run();
    } finally {
      db.close();
    }
    expect(imageHoldsMarker(file)).toBe(true);
  });

  it("an ordinary delete through DotAmi's client already zeroes the words on an encrypted file", async () => {
    const { file, prisma } = await encryptedDb("encrypted-plain-delete");
    await prisma.personStatement.deleteMany();
    await prisma.figure.deleteMany();
    await prisma.expense.deleteMany();
    await prisma.ventureLink.deleteMany();
    await prisma.sourceAccount.deleteMany();
    await prisma.watchedBusiness.deleteMany();
    await prisma.venture.updateMany({ data: { notes: "" } });
    await prisma.$disconnect();
    expect(imageHoldsMarker(file)).toBe(false);
  });

  it("after Delete, the marker is gone from the decrypted image and the file has no free pages", async () => {
    const { folder, file, prisma } = await encryptedDb("encrypted-wiped");
    const kinds = ["ideas", "statements", "expenses"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds) });
    expect(result.status === "deleted" && result.wiped).toBe(true);
    const free = await prisma.$queryRawUnsafe<{ freelist_count: number | bigint }[]>("PRAGMA freelist_count");
    expect(Number(free[0].freelist_count)).toBe(0);
    await prisma.$disconnect();
    expect(imageHoldsMarker(file)).toBe(false);
    expect(markerOnDisk(folder)).toEqual([]);
  });
});

/**
 * The program the lock-holding process runs: one node:sqlite connection to the file named on its
 * command line, driven a line at a time over stdin ("lock" = BEGIN IMMEDIATE, "commit" = COMMIT).
 * It answers each line with "<command> ok" or "<command> error <message>", and exits after its
 * COMMIT or when stdin closes (an unfinished transaction is rolled back when it exits).
 */
const LOCKER_PROGRAM = `
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync(process.argv[1]);
// Wait for a write that is just finishing rather than fail at once: the lock must be taken.
db.prepare("PRAGMA busy_timeout = 5000").run();
const sql = { lock: "BEGIN IMMEDIATE", commit: "COMMIT" };
const lines = require("node:readline").createInterface({ input: process.stdin });
lines.on("line", (command) => {
  try {
    if (!(command in sql)) throw new Error("unknown command");
    db.prepare(sql[command]).run();
    process.stdout.write(command + " ok\\n");
    if (command === "commit") { db.close(); lines.close(); }
  } catch (error) {
    process.stdout.write(command + " error " + String(error && error.message).replace(/\\s+/g, " ") + "\\n");
  }
});
lines.on("close", () => process.exit(0));
`;

/**
 * Another program holding the data file's write lock: a separate node process with its own SQLite
 * connection (what another DotAmi process mid-change looks like). `lock()` resolves once that
 * process's BEGIN IMMEDIATE has succeeded and rejects with SQLite's message if it didn't;
 * `commit()` resolves once the lock is let go and the process has exited.
 *
 * Why a separate process, and not a connection in this one (CI runs 37866604298, 37873788136,
 * 37875709156 and 37885770339):
 * - A second PrismaClient keeps a pool of connections and sends each query to whichever one is
 *   free, so a raw BEGIN and its COMMIT can go to two different connections. The COMMIT then fails
 *   with "cannot commit - no transaction is active" and the lock stays held into the next test.
 * - A node:sqlite connection in this process uses node's own copy of SQLite, while Prisma's engine
 *   carries another. On Linux SQLite's file locks are POSIX locks, which belong to the whole
 *   process, so two copies in one process never block each other: the "lock" held nothing, and
 *   four tests failed on the Linux runner while passing on Windows.
 * Locks between two processes are real on every system, and one connection in one process has
 * nowhere else to send its COMMIT.
 */
function startLocker(file: string) {
  const child = spawn(process.execPath, ["--no-warnings", "-e", LOCKER_PROGRAM, file], { stdio: ["pipe", "pipe", "pipe"] });
  openLockers.add(child);
  const exited = new Promise<void>((done) => child.once("exit", () => (openLockers.delete(child), done())));
  // Answers arrive in the order the commands were sent, one line each.
  const waiting: Array<(answer: string) => void> = [];
  createInterface({ input: child.stdout }).on("line", (answer) => waiting.shift()?.(answer));
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += String(chunk)));
  const send = (command: "lock" | "commit") =>
    new Promise<void>((resolve, reject) => {
      waiting.push((answer) => (answer === `${command} ok` ? resolve() : reject(new Error(`locker: ${answer}`))));
      // A process that dies first (node:sqlite missing, file unreadable) fails the test, not hangs it.
      void exited.then(() => reject(new Error(`locker exited before answering "${command}": ${stderr}`)));
      child.stdin.write(`${command}\n`);
    });
  return {
    lock: () => send("lock"),
    commit: async () => {
      await send("commit");
      await exited;
    },
    /** Ends the process without committing (its transaction, if any, is rolled back). */
    end: async () => {
      child.stdin.end();
      await exited;
    },
  };
}

/**
 * Makes the next VACUUM on `prisma` meet a real lock: just before it runs, another process
 * (startLocker) starts a write transaction on the same file. The VACUUM itself is the real one and
 * fails with SQLite's own "database is locked".
 *
 * `state` says whether the lock was really taken and how the wipe's VACUUM ended, so a test can
 * check that the wipe failed on this lock and not on something else (had the lock not been taken,
 * or not blocked Prisma, the wipe would answer false for the wrong reason, or true).
 */
function lockBeforeNextWipe(prisma: PrismaClient, url: string) {
  const locker = startLocker(url.replace(/^file:/, ""));
  const state = { held: false, query: "", error: "" };
  const real = prisma.$executeRawUnsafe.bind(prisma);
  const spy = vi.spyOn(prisma, "$executeRawUnsafe").mockImplementationOnce((async (query: string, ...values: unknown[]) => {
    await locker.lock();
    state.held = true;
    state.query = query;
    try {
      return await real(query, ...values);
    } catch (error) {
      state.error = String((error as { meta?: { message?: unknown } }).meta?.message ?? "");
      throw error;
    }
  }) as typeof prisma.$executeRawUnsafe);
  return {
    state,
    release: async () => {
      spy.mockRestore();
      if (state.held) await locker.commit();
      else await locker.end();
    },
  };
}

/** The wipe ran its VACUUM while the lock was held, and SQLite refused it for that lock. */
function expectWipeMetTheLock(lock: ReturnType<typeof lockBeforeNextWipe>) {
  expect(lock.state).toEqual({ held: true, query: "VACUUM", error: expect.stringMatching(/database is locked/) });
}

/** Is this statement's text anywhere in the data file's bytes? */
const statementInFile = (folder: string) => readFileSync(path.join(folder, "dotami.db")).includes(Buffer.from(`statement ${MARKER}`));

describe("when the wipe can't run, the rows are still gone and the person is told", () => {
  it("another connection mid-change: the wipe says false instead of throwing, and works once that finishes", async () => {
    const { prisma, url } = makeDb("wipe-locked");
    await seed(prisma);
    await prisma.personStatement.deleteMany();
    const lock = lockBeforeNextWipe(prisma, url);
    expect(await wipeFreeSpace(prisma)).toBe(false);
    expectWipeMetTheLock(lock);
    await lock.release();
    expect(await wipeFreeSpace(prisma)).toBe(true);
  });

  it("deleteData still deletes, answers wiped: false, and a later wipe finishes the job", async () => {
    const { prisma, url, folder } = makeDb("wipe-owed");
    await seed(prisma);
    const lock = lockBeforeNextWipe(prisma, url);
    const result = await deleteData(prisma, { kinds: ["statements"], seen: await seenFor(prisma, ["statements"]) });
    expect(result).toEqual({ status: "deleted", deleted: { PersonStatement: 2 }, left: { PersonStatement: 0 }, wiped: false });
    expectWipeMetTheLock(lock);
    await lock.release();
    expect(await prisma.personStatement.count()).toBe(0);
    // This is why the page says the space isn't wiped yet: the deleted words are still in the file.
    await prisma.$disconnect();
    expect(statementInFile(folder)).toBe(true);
    expect(await wipeFreeSpace(prisma)).toBe(true);
    await prisma.$disconnect();
    expect(statementInFile(folder)).toBe(false);
  });

  it("when the file can't be read back after the delete, it says deleted with no count, not 'nothing was deleted'", async () => {
    const { prisma } = makeDb("read-back");
    await seed(prisma);
    // Right after the wipe the table vanishes, so the read-back count fails for real.
    const real = prisma.$executeRawUnsafe.bind(prisma);
    const spy = vi.spyOn(prisma, "$executeRawUnsafe").mockImplementationOnce((async (query: string) => {
      const n = await real(query);
      await real(`ALTER TABLE "PersonStatement" RENAME TO "PersonStatementGone"`);
      return n;
    }) as typeof prisma.$executeRawUnsafe);
    const result = await deleteData(prisma, { kinds: ["statements"], seen: await seenFor(prisma, ["statements"]) });
    spy.mockRestore();
    expect(result).toEqual({ status: "deleted", deleted: { PersonStatement: 2 }, left: null, wiped: true });
  });
});

// ---------------------------------------------------------------------------------------------
// The route: page-only, body read through the shared guard, the right answer for each outcome.

describe("POST /api/your-data/delete", () => {
  type RouteModule = { POST: (request: Request) => Promise<Response> };
  let route: RouteModule;
  let db: ReturnType<typeof makeDb>;
  const previousUrl = process.env.DATABASE_URL;

  beforeAll(async () => {
    db = makeDb("route");
    // The route builds its own client from DATABASE_URL when first imported.
    process.env.DATABASE_URL = db.url;
    route = await import("@/app/api/your-data/delete/route");
    await seed(db.prisma);
  }, 120_000);

  afterAll(async () => {
    await (await import("@/lib/prisma")).prisma.$disconnect();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  });

  afterEach(() => __resetRateLimitStateForTests());

  const post = (body: unknown, headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) =>
    new Request("http://localhost/api/your-data/delete", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("refuses anything that isn't DotAmi's own page (an agent, a script, another site), and deletes nothing", async () => {
    const seen = await seenFor(db.prisma, ["statements"]);
    const callers: Record<string, string>[] = [{}, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "none" }, { "sec-fetch-site": "same-site" }];
    for (const headers of callers) {
      const res = await route.POST(post({ kinds: ["statements"], seen }, headers));
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toMatch(/Only DotAmi's own window/);
    }
    expect(await db.prisma.personStatement.count()).toBe(2);
  });

  it("reads its body through the shared guard: not JSON, or too big, is refused", async () => {
    const notJson = new Request("http://localhost/api/your-data/delete", {
      method: "POST",
      headers: { "content-type": "text/plain", "sec-fetch-site": "same-origin" },
      body: "kinds=statements",
    });
    expect((await route.POST(notJson)).status).toBe(415);
    const big = await route.POST(post({ kinds: ["statements"], pad: "x".repeat(20_000) }));
    expect(big.status).toBe(413);
    expect(await db.prisma.personStatement.count()).toBe(2);
  });

  it("answers 400 for a kind it can't delete, and 409 with fresh counts when something changed", async () => {
    expect((await route.POST(post({ kinds: ["remembered-columns"], seen: {} }))).status).toBe(400);
    const stale = await route.POST(post({ kinds: ["statements"], seen: { PersonStatement: 5 } }));
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { counts: Record<string, number> }).counts).toEqual({ PersonStatement: 2 });
    expect(await db.prisma.personStatement.count()).toBe(2);
  });

  it("answers 503 'nothing was deleted' when another program holds the file for the whole delete, and deletes nothing", async () => {
    const seen = await seenFor(db.prisma, ["statements"]);
    const locker = startLocker(db.file);
    await locker.lock();
    // The delete waits out the database's busy timeout, then gives up; the route says so.
    const res = await route.POST(post({ kinds: ["statements"], seen }));
    await locker.commit();
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toMatch(/nothing was deleted/);
    expect(await db.prisma.personStatement.count()).toBe(2);
    // The next test sends the same delete with the lock gone, and it goes through: the app's
    // client isn't left holding a half-finished transaction.
  });

  it("deletes what was ticked and says it is wiped", async () => {
    const res = await route.POST(post({ kinds: ["statements"], seen: await seenFor(db.prisma, ["statements"]) }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "deleted", deleted: { PersonStatement: 2 }, left: { PersonStatement: 0 }, wiped: true });
    expect(await db.prisma.personStatement.count()).toBe(0);
  });

  it("when the wipe meets a lock it still answers 200 'deleted' with wiped: false, and the retry finishes it", async () => {
    const appPrisma = (await import("@/lib/prisma")).prisma;
    const lock = lockBeforeNextWipe(appPrisma, db.url);
    const res = await route.POST(post({ kinds: ["figures"], seen: await seenFor(db.prisma, ["figures"]) }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "deleted", deleted: { Figure: 2 }, left: { Figure: 0 }, wiped: false });
    expectWipeMetTheLock(lock);
    await lock.release();
    expect(await db.prisma.figure.count()).toBe(0);
    // The wipe the lock stopped is owed, in the note beside the data file.
    expect(readWipePending(db.file)).toEqual({ since: expect.any(String), backups: [], receiptFolders: [] });
    const retry = await route.POST(post({ retryWipe: true }));
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ wiped: true, backupsLeft: 0, receiptFoldersLeft: 0 });
    expect(existsSync(wipePendingFile(db.file))).toBe(false);
  });

  it("runs the wipe again on its own when asked, from the page only", async () => {
    const res = await route.POST(post({ retryWipe: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ wiped: true, backupsLeft: 0, receiptFoldersLeft: 0 });
    expect((await route.POST(post({ retryWipe: true }, {}))).status).toBe(403);
  });

  it("“Your receipts” removes every receipt and its file and keeps the records; “Your expense records” takes receipts with them", async () => {
    const { addReceipt } = await import("@/lib/expenses/receipts/store");
    const folder = path.join(db.folder, "receipts");
    const files = () => (existsSync(folder) ? readdirSync(folder).sort() : []);
    const agreed = async () => {
      const e = await unattachedExpense(db.prisma);
      return db.prisma.expense.update({ where: { id: e.id }, data: { status: "confirmed", agreedAt: new Date() } });
    };
    const first = await agreed();
    const second = await agreed();
    const pdfBytes = new Uint8Array(Buffer.from("%PDF-1.4\n% a receipt\n", "latin1"));
    await addReceipt(db.prisma, folder, first.id, pdfBytes);
    await addReceipt(db.prisma, folder, second.id, pdfBytes);
    // The person's own file in the folder is never DotAmi's to delete.
    writeFileSync(path.join(folder, "mine.txt"), "mine");
    expect(files()).toHaveLength(3);
    const expensesBefore = await db.prisma.expense.count();

    const res = await route.POST(post({ kinds: ["receipts"], seen: await seenFor(db.prisma, ["receipts"]) }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: "deleted",
      deleted: { Receipt: 2 },
      left: { Receipt: 0 },
      wiped: true,
      receiptFiles: { removed: 2, failed: 0, kept: 0 },
    });
    expect(files()).toEqual(["mine.txt"]);
    expect(await db.prisma.expense.count()).toBe(expensesBefore);

    // Deleting the expense records takes their receipts, rows and files, with them.
    await addReceipt(db.prisma, folder, first.id, pdfBytes);
    expect(files()).toHaveLength(2);
    const kinds = ["expenses"];
    const seen = await seenFor(db.prisma, kinds);
    expect(seen.Receipt).toBe(1);
    const gone = await route.POST(post({ kinds, seen }));
    expect(gone.status).toBe(200);
    expect(((await gone.json()) as { receiptFiles: unknown }).receiptFiles).toEqual({ removed: 1, failed: 0, kept: 0 });
    expect(files()).toEqual(["mine.txt"]);
    expect(await db.prisma.receipt.count()).toBe(0);
  });

  it("deletes the safety copies beside its own data file when that box is ticked", async () => {
    const copy = await makeSafetyCopy(db.prisma, db.file);
    const stale = await route.POST(post({ kinds: ["backups"], seen: { backups: 0, [SET_ASIDE_RECEIPTS_KEY]: 0 } }));
    expect(stale.status).toBe(409);
    expect(existsSync(copy)).toBe(true);

    const res = await route.POST(post({ kinds: ["backups"], seen: { backups: 1, [SET_ASIDE_RECEIPTS_KEY]: 0 } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: "deleted",
      deleted: { backups: 1, [SET_ASIDE_RECEIPTS_KEY]: 0 },
      left: { backups: 0, [SET_ASIDE_RECEIPTS_KEY]: 0 },
      wiped: true,
    });
    expect(existsSync(copy)).toBe(false);
    expect(existsSync(wipePendingFile(db.file))).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// [8d] The safety copies in the backups folder, and the note that keeps an unfinished wipe owed.

describe("the safety copies in the backups folder", () => {
  it("shows the problem is real: Delete without that box leaves the deleted words in the safety copy", async () => {
    const { prisma, file, folder } = makeDb("copies-untouched");
    await seed(prisma);
    await makeSafetyCopy(prisma, file);
    // Expense records stay when ideas are deleted, so their box is ticked too: every marker goes.
    const kinds = ["ideas", "statements", "expenses"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds) }, { dataFile: file });
    expect(result.status === "deleted" && result.wiped).toBe(true);
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual(["backups/dotami-before-restore-1760000000000.db"]);
  });

  it("with the box ticked, DotAmi's copies go and the deleted words are in no file; anything else in the folder stays", async () => {
    const { prisma, file, folder } = makeDb("copies-deleted");
    await seed(prisma);
    await makeSafetyCopy(prisma, file, "dotami-before-restore-1760000000000.db");
    await makeSafetyCopy(prisma, file, "dotami-before-20261008005701_settings-1760000000001.db");
    const notes = path.join(folder, "backups", "my own notes.txt");
    writeFileSync(notes, "the person's own file");
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toHaveLength(3);

    // Expense records stay when ideas are deleted, so their box is ticked too: every marker goes.
    const kinds = ["ideas", "statements", "expenses", "backups"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds, 2) }, { dataFile: file });
    expect(result).toMatchObject({ status: "deleted", wiped: true });
    if (result.status !== "deleted") throw new Error("not deleted");
    expect(result.deleted[SAFETY_COPIES_KEY]).toBe(2);
    expect(result.left?.[SAFETY_COPIES_KEY]).toBe(0);
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual([]);
    expect(readdirSync(path.join(folder, "backups"))).toEqual(["my own notes.txt"]);
    expect(readFileSync(notes, "utf8")).toBe("the person's own file");
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("deletes nothing when the number of safety copies changed since the person looked, and leaves no note", async () => {
    const { prisma, file } = makeDb("copies-changed");
    await seed(prisma);
    const copy = await makeSafetyCopy(prisma, file);
    const before = await countAll(prisma);
    const kinds = ["statements", "backups"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds, 0) }, { dataFile: file });
    expect(result).toEqual({ status: "changed", counts: { PersonStatement: 2, backups: 1, [SET_ASIDE_RECEIPTS_KEY]: 0 } });
    expect(existsSync(copy)).toBe(true);
    expect(await countAll(prisma)).toEqual(before);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("when a table's count changed, the copies stay and an earlier note is put back exactly as it was", async () => {
    const { prisma, file } = makeDb("copies-table-changed");
    await seed(prisma);
    const copy = await makeSafetyCopy(prisma, file);
    // An earlier Delete still owes a copy that is already gone (it doesn't matter which).
    writeWipePending(file, { backups: ["dotami-before-restore-1.db"], since: "2026-10-01T00:00:00.000Z" });
    const kinds = ["statements", "backups"];
    const seen = { ...(await seenFor(prisma, kinds, 1)), PersonStatement: 5 };
    const result = await deleteData(prisma, { kinds, seen }, { dataFile: file });
    expect(result).toEqual({ status: "changed", counts: { PersonStatement: 2, backups: 1, [SET_ASIDE_RECEIPTS_KEY]: 0 } });
    expect(existsSync(copy)).toBe(true);
    // The copy the person didn't end up deleting is NOT owed: the next start must not delete it.
    expect(readWipePending(file)).toEqual({ since: "2026-10-01T00:00:00.000Z", backups: ["dotami-before-restore-1.db"], receiptFolders: [] });
  });

  it("refuses the box when this copy's database isn't a file (there is no folder to look in)", async () => {
    const { prisma } = makeDb("copies-no-file");
    await expect(deleteData(prisma, { kinds: ["backups"], seen: { backups: 0 } })).rejects.toThrow(/no data folder/);
  });
});

describe("a wipe that couldn't finish stays owed in a note beside the data file", () => {
  it("writes the note before the wipe starts and removes it once the wipe has worked", async () => {
    const { prisma, file } = makeDb("note-order");
    await seed(prisma);
    let notedDuringWipe: boolean | null = null;
    const real = prisma.$executeRawUnsafe.bind(prisma);
    const spy = vi.spyOn(prisma, "$executeRawUnsafe").mockImplementation((async (query: string, ...values: unknown[]) => {
      if (query === "VACUUM") notedDuringWipe = existsSync(wipePendingFile(file));
      return real(query, ...values);
    }) as typeof prisma.$executeRawUnsafe);
    const result = await deleteData(prisma, { kinds: ["statements"], seen: await seenFor(prisma, ["statements"]) }, { dataFile: file });
    spy.mockRestore();
    expect(result).toMatchObject({ status: "deleted", wiped: true });
    expect(notedDuringWipe).toBe(true);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("when the wipe meets a lock, the note stays, and 'Try the wipe again' finishes it and removes the note", async () => {
    const { prisma, url, file, folder } = makeDb("note-locked");
    await seed(prisma);
    const lock = lockBeforeNextWipe(prisma, url);
    const result = await deleteData(prisma, { kinds: ["statements"], seen: await seenFor(prisma, ["statements"]) }, { dataFile: file });
    expectWipeMetTheLock(lock);
    await lock.release();
    expect(result).toMatchObject({ status: "deleted", wiped: false });
    expect(readWipePending(file)).toEqual({ since: expect.any(String), backups: [], receiptFolders: [] });
    await prisma.$disconnect();
    expect(statementInFile(folder)).toBe(true);

    expect(await finishWipe(prisma, { dataFile: file })).toEqual({ wiped: true, backupsLeft: 0, receiptFoldersLeft: 0 });
    await prisma.$disconnect();
    expect(statementInFile(folder)).toBe(false);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("a safety copy another program holds open stays owed in the note, and is deleted once it is free", async () => {
    const { prisma, file, folder } = makeDb("note-copy-busy");
    await seed(prisma);
    const copy = await makeSafetyCopy(prisma, file);
    const busy = () => {
      throw Object.assign(new Error("resource busy or locked"), { code: "EBUSY" });
    };
    // Everything that holds the marker goes, so only the busy copy can still hold it.
    const kinds = ["ideas", "statements", "expenses", "backups"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds, 1) }, { dataFile: file, remove: busy });
    expect(result).toMatchObject({
      status: "deleted",
      deleted: { PersonStatement: 2, backups: 0 },
      left: { PersonStatement: 0, Venture: 0, backups: 1 },
      wiped: true,
    });
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual(["backups/dotami-before-restore-1760000000000.db"]);
    expect(existsSync(copy)).toBe(true);
    expect(readWipePending(file)?.backups).toEqual([path.basename(copy)]);

    expect(await finishWipe(prisma, { dataFile: file })).toEqual({ wiped: true, backupsLeft: 0, receiptFoldersLeft: 0 });
    expect(existsSync(copy)).toBe(false);
    expect(existsSync(wipePendingFile(file))).toBe(false);
    await prisma.$disconnect();
    expect(markerOnDisk(folder)).toEqual([]);
  });

  it("a later Delete also finishes what an earlier one still owed", async () => {
    const { prisma, file } = makeDb("note-carried");
    await seed(prisma);
    const owed = await makeSafetyCopy(prisma, file, "dotami-before-restore-1.db");
    writeWipePending(file, { backups: [path.basename(owed)] });
    const result = await deleteData(prisma, { kinds: ["settings"], seen: await seenFor(prisma, ["settings"]) }, { dataFile: file });
    expect(result).toMatchObject({ status: "deleted", wiped: true });
    expect(existsSync(owed)).toBe(false);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// [8i] The receipt folders set aside in the backups folder: Start a new key's receipts-locked-… and a
// restore's receipts-before-restore-… (docs/architecture/expense-records.md § 11).

describe("the receipt folders set aside in the backups folder", () => {
  /** A receipt file name as DotAmi gives one. */
  const receiptName = (extension = "png") => `${randomBytes(16).toString("hex")}.${extension}`;
  /** Bytes no other file holds, so finding them can only mean the file wasn't cleared. */
  const unique = (label: string) => Buffer.concat([Buffer.from(`zq-delete-set-aside-${label}-`), randomBytes(24)]);

  /** A folder in the data file's backups folder holding the files named. */
  function setAside(file: string, name: string, files: Record<string, string | Buffer>) {
    const folder = path.join(path.dirname(file), "backups", name);
    mkdirSync(folder, { recursive: true });
    for (const [f, body] of Object.entries(files)) writeFileSync(path.join(folder, f), body);
    return folder;
  }

  /** Every file under `folder` holding any of `needles`. */
  function holdingAny(folder: string, needles: Buffer[], prefix = ""): string[] {
    return readdirSync(folder, { withFileTypes: true }).flatMap((item) => {
      const full = path.join(folder, item.name);
      if (item.isDirectory()) return holdingAny(full, needles, `${prefix}${item.name}/`);
      const bytes = readFileSync(full);
      return needles.some((n) => bytes.includes(n)) ? [`${prefix}${item.name}`] : [];
    });
  }

  it("shows the problem is real: Delete without that box leaves them, every byte", async () => {
    const { prisma, file, folder } = makeDb("set-aside-untouched");
    await seed(prisma);
    const bytes = [unique("locked"), unique("restore")];
    setAside(file, "receipts-locked-1760000000000", { [receiptName()]: bytes[0], "receipts.key": "{}" });
    setAside(file, "receipts-before-restore-1760000000001", { [receiptName("pdf")]: bytes[1] });
    const kinds = ["statements", "receipts"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds) }, { dataFile: file });
    expect(result.status).toBe("deleted");
    await prisma.$disconnect();
    expect(holdingAny(folder, bytes).sort()).toHaveLength(2);
  });

  it("with the safety-copies box ticked they go too, and nothing of their files is in any file; the person's own file stays", async () => {
    const { prisma, file, folder } = makeDb("set-aside-deleted");
    await seed(prisma);
    await makeSafetyCopy(prisma, file);
    const bytes = [unique("locked-a"), unique("locked-key"), unique("restore-a"), unique("restore-b")];
    const locked = setAside(file, "receipts-locked-1760000000000", { [receiptName()]: bytes[0], "receipts.key": bytes[1] });
    const before = setAside(file, "receipts-before-restore-1760000000001", {
      [receiptName("heic")]: bytes[2],
      [`${receiptName("pdf")}.partial`]: bytes[3],
      "my scan.png": "the person's own",
    });
    await prisma.$disconnect();
    expect(holdingAny(folder, bytes)).toHaveLength(4);

    const kinds = ["ideas", "statements", "expenses", "backups"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds, 1, 2) }, { dataFile: file });
    expect(result).toMatchObject({ status: "deleted", wiped: true });
    if (result.status !== "deleted") throw new Error("not deleted");
    expect(result.deleted[SET_ASIDE_RECEIPTS_KEY]).toBe(2);
    expect(result.left?.[SET_ASIDE_RECEIPTS_KEY]).toBe(0);
    expect(result.deleted[SAFETY_COPIES_KEY]).toBe(1);
    await prisma.$disconnect();
    expect(existsSync(locked)).toBe(false);
    expect(readdirSync(before)).toEqual(["my scan.png"]);
    // The byte scan: no file anywhere beside the data file holds anything of the cleared files.
    expect(holdingAny(folder, bytes)).toEqual([]);
    expect(markerOnDisk(folder)).toEqual([]);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("deletes nothing when the number of set-aside folders changed since the person looked, and leaves no note", async () => {
    const { prisma, file } = makeDb("set-aside-changed");
    await seed(prisma);
    const aside = setAside(file, "receipts-locked-1760000000000", { [receiptName()]: "locked" });
    const before = await countAll(prisma);
    const kinds = ["statements", "backups"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds, 0, 0) }, { dataFile: file });
    expect(result).toEqual({ status: "changed", counts: { PersonStatement: 2, backups: 0, [SET_ASIDE_RECEIPTS_KEY]: 1 } });
    expect(readdirSync(aside)).toHaveLength(1);
    expect(await countAll(prisma)).toEqual(before);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("a folder whose file another program holds open stays owed in the note, and Finish it now clears it", async () => {
    const { prisma, file } = makeDb("set-aside-busy");
    await seed(prisma);
    const busyName = receiptName();
    const aside = setAside(file, "receipts-before-restore-1760000000000", { [busyName]: "held open", [receiptName()]: "free" });
    const busy = (target: string) => {
      if (target.endsWith(busyName)) throw Object.assign(new Error("resource busy or locked"), { code: "EBUSY" });
      rmSync(target);
    };
    const kinds = ["statements", "backups"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds, 0, 1) }, { dataFile: file, remove: busy });
    expect(result).toMatchObject({
      status: "deleted",
      deleted: { PersonStatement: 2, backups: 0, [SET_ASIDE_RECEIPTS_KEY]: 0 },
      left: { PersonStatement: 0, backups: 0, [SET_ASIDE_RECEIPTS_KEY]: 1 },
      wiped: true,
    });
    expect(readdirSync(aside)).toEqual([busyName]);
    expect(readWipePending(file)).toEqual({ since: expect.any(String), backups: [], receiptFolders: [path.basename(aside)] });

    expect(await finishWipe(prisma, { dataFile: file })).toEqual({ wiped: true, backupsLeft: 0, receiptFoldersLeft: 0 });
    expect(existsSync(aside)).toBe(false);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("the note written before anything is removed already owes the ticked folders, so a removal cut short is finished later", async () => {
    const { prisma, file } = makeDb("set-aside-note-first");
    await seed(prisma);
    const aside = setAside(file, "receipts-locked-1760000000000", { [receiptName()]: "locked" });
    // Read the note at the moment the first file is about to go: that is what a computer switched
    // off mid-removal would leave behind for the next start.
    let noteAtFirstRemoval: ReturnType<typeof readWipePending> | undefined;
    const watching = (target: string) => {
      if (noteAtFirstRemoval === undefined) noteAtFirstRemoval = readWipePending(file);
      rmSync(target);
    };
    const kinds = ["statements", "backups"];
    const result = await deleteData(prisma, { kinds, seen: await seenFor(prisma, kinds, 0, 1) }, { dataFile: file, remove: watching });
    expect(result).toMatchObject({ status: "deleted", wiped: true });
    expect(noteAtFirstRemoval?.receiptFolders).toEqual([path.basename(aside)]);
    expect(existsSync(aside)).toBe(false);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("when a table's count changed, the folders stay, and none is owed", async () => {
    const { prisma, file } = makeDb("set-aside-table-changed");
    await seed(prisma);
    const aside = setAside(file, "receipts-locked-1760000000000", { [receiptName()]: "locked" });
    const kinds = ["statements", "backups"];
    const seen = { ...(await seenFor(prisma, kinds, 0, 1)), PersonStatement: 5 };
    const result = await deleteData(prisma, { kinds, seen }, { dataFile: file });
    expect(result).toEqual({ status: "changed", counts: { PersonStatement: 2, backups: 0, [SET_ASIDE_RECEIPTS_KEY]: 1 } });
    expect(readdirSync(aside)).toHaveLength(1);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// S2.5.51, pull request 1: delete ONE idea by itself (build list item 91, for ideas). Before it,
// only "Your ideas" on this page could delete an idea, and only every idea at once.

/** Words only the first idea owns: after its delete they must be nowhere in the file's bytes. */
const IDEA_WORDS = "zq-idea-words-3317";
/** Words in rows that stay when the idea goes (its expense records, the sentence typed for it): they must stay. */
const KEPT_WORDS = "zq-kept-words-9904";
/** Words the other ideas own: a delete of the first idea must not touch them. */
const OTHER_WORDS = "zq-other-idea-6620";
const REMINDER_DAY = "2026-12-31";

/** The invented road the cockpit tests use, so a step's progress can be written (road 0's is the map's own). */
const roadCatalog = { roads: [inventedRoad()], skillItems: inventedSkillItems };

/**
 * Three ideas, the first holding something in every table an idea owns (and its words), the other two
 * holding the same under their own words, so "the others are untouched" can be checked row by row.
 * Links run a→b, c→a (the first idea at either end) and b→c (between the others). Every idea has a
 * reminder switch on and a "Not this time" answer.
 */
async function seedIdeas(prisma: PrismaClient) {
  const a = (await ensureVentureFromScenario(prisma, demoScenarios[0])).ventureId;
  const b = (await ensureVentureFromScenario(prisma, demoScenarios[1])).ventureId;
  const third = { ...demoScenarios[0], id: "demo-third-idea", profile: { ...demoScenarios[0].profile, name: "Third idea" } };
  const c = (await ensureVentureFromScenario(prisma, third)).ventureId;
  const owner = { [a]: IDEA_WORDS, [b]: OTHER_WORDS, [c]: OTHER_WORDS } as Record<string, string>;
  await prisma.venture.update({ where: { id: a }, data: { name: `Idea ${IDEA_WORDS}` } });
  for (const id of [a, b, c]) {
    await prisma.venture.update({ where: { id }, data: { notes: `note ${owner[id]}` } });
    await chooseRoad(prisma, id, "road-invented-test-only", roadCatalog);
    await setStepProgress(prisma, id, { roadId: "road-invented-test-only", stepId: "step-invented-train", status: "done" }, roadCatalog);
    await addWatched(prisma, id, { nameAsTyped: `watched ${owner[id]}`, url: "https://example.com/", note: `watched note ${owner[id]}` });
    await prisma.figure.create({
      data: {
        ventureId: id,
        kind: "gross-revenue",
        periodStart: new Date("2026-08-01T00:00:00Z"),
        periodEnd: new Date("2026-08-31T00:00:00Z"),
        amountCents: BigInt(123_456),
        sourceKind: "file",
        sourceLabel: `sales ${owner[id]}.xlsx`,
      },
    });
  }
  await prisma.ventureLink.create({ data: { fromId: a, toId: b, kind: "RELATED", note: `link ${IDEA_WORDS}` } });
  await prisma.ventureLink.create({ data: { fromId: c, toId: a, kind: "RELATED", note: `back link ${IDEA_WORDS}` } });
  await prisma.ventureLink.create({ data: { fromId: b, toId: c, kind: "RELATED", note: `link ${OTHER_WORDS}` } });
  // Records that stay when their idea goes: two on the first idea (one of them turned down), one on the second, one on none.
  const expense = (ventureId: string | null, paidTo: string, status = "proposed") =>
    prisma.expense.create({
      data: {
        ventureId,
        date: new Date("2026-08-15T00:00:00Z"),
        amountCents: BigInt(4_599),
        paidTo,
        whatFor: "printer paper",
        status,
        sourceKind: "typed",
        sourceLabel: "typed by you",
      },
    });
  await expense(a, `seller ${KEPT_WORDS}`);
  await expense(a, `seller two ${KEPT_WORDS}`, "discarded");
  await expense(b, `seller ${OTHER_WORDS}`);
  await unattachedExpense(prisma);
  // The sentence typed on the front door for each idea (one statement each), and one about the person.
  await addSentence(prisma, a, `sentence ${KEPT_WORDS}`);
  await addSentence(prisma, b, `sentence ${OTHER_WORDS}`);
  await addTypedStatement(prisma, { text: "about me", saidAt: "2026-09-03" });
  await writeSetting(prisma, "figure-reminders", {
    cadences: ["yearly"],
    ideaIds: [a, b, c],
    dismissed: [a, b, c].map((ideaId) => ({ ideaId, cadence: "yearly", periodEnd: REMINDER_DAY })),
  });
  return { a, b, c, aKey: demoScenarios[0].id };
}

/** A statement typed for one idea, as the intake's first save keeps one (tied to the idea by `ventureId`). */
async function addSentence(prisma: PrismaClient, ventureId: string, text: string) {
  const row = await addTypedStatement(prisma, { text, saidAt: "2026-09-01" });
  return prisma.personStatement.update({ where: { id: row.id }, data: { ventureId } });
}

/** What the page would send: the counts the confirmation showed. */
const holdingsOf = (prisma: PrismaClient, id: string) => countIdeaHoldings(prisma, id);

describe("deleting one idea by itself", () => {
  it("shows the gap is real: a bare row delete (all DotAmi could do for one idea) leaves its words in the file and its number in the reminder setting", async () => {
    // The control: it uses only code that is on main, so it passes before the fix and after it.
    const { prisma, folder } = makeDb("one-idea-control");
    const { a } = await seedIdeas(prisma);
    await prisma.venture.delete({ where: { id: a } });
    expect(await prisma.venture.count()).toBe(2);
    expect((await readSetting(prisma, "figure-reminders")).ideaIds).toContain(a);
    await prisma.$disconnect();
    expect(markerOnDisk(folder, "", IDEA_WORDS)).toEqual(["dotami.db"]);
  });

  it("counts what hangs off the idea: its own tables at either end of a link, and the records that would stay", async () => {
    const { prisma } = makeDb("one-idea-holdings");
    const { a, b } = await seedIdeas(prisma);
    expect(await holdingsOf(prisma, a)).toEqual({
      VentureLink: 2,
      ScenarioState: 1,
      StepProgress: 1,
      Figure: 1,
      WatchedBusiness: 1,
      "Expense.ventureId": 2,
      "PersonStatement.ventureId": 1,
    });
    expect(await holdingsOf(prisma, b)).toEqual({
      VentureLink: 2,
      ScenarioState: 1,
      StepProgress: 1,
      Figure: 1,
      WatchedBusiness: 1,
      "Expense.ventureId": 1,
      "PersonStatement.ventureId": 1,
    });
  });

  it("deletes that idea and what it owns, and every other idea and everything of theirs stays as it was", async () => {
    const { prisma } = makeDb("one-idea-others-stay");
    const { a, b, c, aKey } = await seedIdeas(prisma);
    const beforeAll = await countAll(prisma);
    const otherRows = async () => ({
      ventures: await prisma.venture.findMany({ where: { id: { in: [b, c] } }, orderBy: { id: "asc" } }),
      states: await prisma.scenarioState.findMany({ where: { ventureId: { in: [b, c] } }, orderBy: { id: "asc" } }),
      steps: await prisma.stepProgress.findMany({ where: { ventureId: { in: [b, c] } }, orderBy: { id: "asc" } }),
      figures: await prisma.figure.findMany({ where: { ventureId: { in: [b, c] } }, orderBy: { id: "asc" } }),
      watched: await prisma.watchedBusiness.findMany({ where: { ventureId: { in: [b, c] } }, orderBy: { id: "asc" } }),
      links: await prisma.ventureLink.findMany({ where: { fromId: b, toId: c } }),
    });
    const othersBefore = await otherRows();

    const result = await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) });
    expect(result).toEqual({
      status: "deleted",
      scenarioSeedKey: aKey,
      deleted: { Venture: 1, VentureLink: 2, ScenarioState: 1, StepProgress: 1, Figure: 1, WatchedBusiness: 1 },
      left: { Venture: 0, VentureLink: 0, ScenarioState: 0, StepProgress: 0, Figure: 0, WatchedBusiness: 0 },
      kept: { Expense: { unlinked: 2, total: 4 }, PersonStatement: { unlinked: 1, total: 3 } },
      remindersCleared: true,
      wiped: true,
    });

    expect(await prisma.venture.findUnique({ where: { id: a } })).toBeNull();
    expect(await otherRows()).toEqual(othersBefore);
    expect(await countAll(prisma)).toEqual({
      ...beforeAll,
      Venture: 2,
      VentureLink: 1,
      ScenarioState: 2,
      StepProgress: 2,
      Figure: 2,
      WatchedBusiness: 2,
    });
  });

  it("keeps the idea's expense records, now 'not attached yet', word for word, turned-down one included", async () => {
    const { prisma } = makeDb("one-idea-expenses");
    const { a, b } = await seedIdeas(prisma);
    await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) });
    const kept = await prisma.expense.findMany({ where: { paidTo: { contains: KEPT_WORDS } }, orderBy: { status: "asc" } });
    expect(kept.map((e) => [e.paidTo, e.ventureId, e.status])).toEqual([
      [`seller two ${KEPT_WORDS}`, null, "discarded"],
      [`seller ${KEPT_WORDS}`, null, "proposed"],
    ]);
    expect(kept.every((e) => e.amountCents === BigInt(4_599) && e.whatFor === "printer paper")).toBe(true);
    // The other idea's record is still attached to it, and the loose one is still loose.
    expect((await prisma.expense.findFirstOrThrow({ where: { paidTo: `seller ${OTHER_WORDS}` } })).ventureId).toBe(b);
    expect(await prisma.expense.count({ where: { ventureId: null } })).toBe(3);
    expect(await prisma.expense.count()).toBe(4);
  });

  it("keeps the sentence typed for the idea among the person's statements, word for word and tied to no idea", async () => {
    const { prisma } = makeDb("one-idea-sentence");
    const { a, b } = await seedIdeas(prisma);
    await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) });
    const mine = await prisma.personStatement.findFirstOrThrow({ where: { text: `sentence ${KEPT_WORDS}` } });
    expect(mine.ventureId).toBeNull();
    // The other idea's sentence is still tied to it, and statements about the person are as they were.
    expect((await prisma.personStatement.findFirstOrThrow({ where: { text: `sentence ${OTHER_WORDS}` } })).ventureId).toBe(b);
    expect(await prisma.personStatement.count()).toBe(3);
  });

  it("takes the idea's number out of the reminder setting (the switch and its 'Not this time' answers) and keeps the rest", async () => {
    const { prisma } = makeDb("one-idea-reminders");
    const { a, b, c } = await seedIdeas(prisma);
    const result = await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) });
    expect(result).toMatchObject({ status: "deleted", remindersCleared: true });
    expect(await readSetting(prisma, "figure-reminders")).toEqual({
      cadences: ["yearly"],
      ideaIds: [b, c],
      dismissed: [b, c].map((ideaId) => ({ ideaId, cadence: "yearly", periodEnd: REMINDER_DAY })),
    });
    // Nothing named the idea there: the setting is as it was, and no row is made for it.
    const fresh = makeDb("one-idea-no-reminders");
    const ideas = await seedIdeas(fresh.prisma);
    await fresh.prisma.setting.deleteMany();
    const again = await deleteIdea(fresh.prisma, ideas.a, { seen: await holdingsOf(fresh.prisma, ideas.a) });
    expect(again).toMatchObject({ status: "deleted", remindersCleared: false });
    expect(await fresh.prisma.setting.count()).toBe(0);
  });

  it("deletes nothing when what hangs off the idea changed since the person looked, and says what is there now", async () => {
    const { prisma } = makeDb("one-idea-changed");
    const { a } = await seedIdeas(prisma);
    const seen = await holdingsOf(prisma, a);
    // The warning said two records stay; a third was attached to the idea since (an import, an agent's proposal).
    await prisma.expense.updateMany({ where: { ventureId: null }, data: { ventureId: a } });
    const before = await countAll(prisma);
    const result = await deleteIdea(prisma, a, { seen });
    expect(result).toEqual({ status: "changed", counts: { ...seen, "Expense.ventureId": 3 } });
    expect(await countAll(prisma)).toEqual(before);
    expect((await readSetting(prisma, "figure-reminders")).ideaIds).toContain(a);
  });

  it("refuses a request that doesn't say what the person saw, and one that is not an idea in this file", async () => {
    const { prisma } = makeDb("one-idea-refusals");
    const { a } = await seedIdeas(prisma);
    await expect(deleteIdea(prisma, a, { seen: undefined })).rejects.toThrow(DeleteInputError);
    await expect(deleteIdea(prisma, a, { seen: { ...(await holdingsOf(prisma, a)), Figure: "1" } })).rejects.toThrow(DeleteInputError);
    await expect(deleteIdea(prisma, "no-such-idea", { seen: await holdingsOf(prisma, a) })).rejects.toThrow(IdeaNotFoundError);
    expect(await prisma.venture.count()).toBe(3);
    // Once deleted it is not there to delete again.
    await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) });
    await expect(deleteIdea(prisma, a, { seen: { VentureLink: 0 } })).rejects.toThrow(IdeaNotFoundError);
  });

  it("deletes nothing at all when the database fails part-way (one transaction), the reminder setting included", async () => {
    const { prisma } = makeDb("one-idea-failure");
    const { a } = await seedIdeas(prisma);
    // The idea's rows go first; the reminder setting then refuses, so the whole delete must roll back.
    await prisma.$executeRawUnsafe(`CREATE TRIGGER refuse_setting_update BEFORE UPDATE ON "Setting" BEGIN SELECT RAISE(ABORT, 'refused'); END;`);
    const before = await countAll(prisma);
    await expect(deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) })).rejects.toThrow();
    expect(await countAll(prisma)).toEqual(before);
    expect(await prisma.venture.findUnique({ where: { id: a } })).not.toBeNull();
  });

  it("goes with exactly the tables the Delete menu says an idea goes with, and keeps exactly the links it says stay", () => {
    // A new table that cascades from an idea must be added to the single delete too, or it would go
    // unreported (and uncounted) here while the menu says it goes.
    const ideas = DELETE_MENU.find((e) => e.id === "ideas")!;
    expect([...ideas.tables, ...ideas.alsoDeletes].sort()).toEqual(["Figure", "ScenarioState", "StepProgress", "Venture", "VentureLink", "WatchedBusiness"]);
    expect(keptLinks([ideas]).map(keptLinkKey).sort()).toEqual(["Expense.ventureId", "PersonStatement.ventureId"]);
  });
});

describe("the deleted idea's words are gone from the file, not just hidden", () => {
  it("after the delete the idea's words are in no file of the data folder, the words that stay and the other ideas' words still are, and the file has no free pages", async () => {
    const { prisma, folder } = makeDb("one-idea-wiped");
    const { a } = await seedIdeas(prisma);
    await prisma.$disconnect();
    expect(markerOnDisk(folder, "", IDEA_WORDS)).toEqual(["dotami.db"]);

    const result = await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) });
    expect(result).toMatchObject({ status: "deleted", wiped: true });
    const free = await prisma.$queryRawUnsafe<{ freelist_count: number | bigint }[]>("PRAGMA freelist_count");
    expect(Number(free[0].freelist_count)).toBe(0);
    await prisma.$disconnect();
    // The idea's name, notes, link notes, watched businesses and figure labels: gone.
    expect(markerOnDisk(folder, "", IDEA_WORDS)).toEqual([]);
    // The records that stay and the other ideas are still in the file: the scan can find words, and the delete took only this idea's.
    expect(markerOnDisk(folder, "", KEPT_WORDS)).toEqual(["dotami.db"]);
    expect(markerOnDisk(folder, "", OTHER_WORDS)).toEqual(["dotami.db"]);
    expect(existsSync(path.join(folder, "dotami.db-journal"))).toBe(false);
  });

  it("a wipe that can't run leaves the rows gone, says wiped: false, keeps the wipe-pending note, and 'Try the wipe again' finishes it", async () => {
    const { prisma, url, file, folder } = makeDb("one-idea-wipe-owed");
    const { a } = await seedIdeas(prisma);
    const lock = lockBeforeNextWipe(prisma, url);
    const result = await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) }, { dataFile: file });
    expect(result).toMatchObject({ status: "deleted", wiped: false });
    expectWipeMetTheLock(lock);
    await lock.release();
    expect(await prisma.venture.findUnique({ where: { id: a } })).toBeNull();
    // The note beside the file says a wipe is owed, so the desktop app finishes it at its next start.
    expect(existsSync(wipePendingFile(file))).toBe(true);
    await prisma.$disconnect();
    expect(markerOnDisk(folder, "", IDEA_WORDS)).toEqual(["dotami.db"]);
    expect(await finishWipe(prisma, { dataFile: file })).toEqual({ wiped: true, backupsLeft: 0, receiptFoldersLeft: 0 });
    await prisma.$disconnect();
    expect(markerOnDisk(folder, "", IDEA_WORDS)).toEqual([]);
    expect(existsSync(wipePendingFile(file))).toBe(false);
  });

  it("writes the note before anything is deleted, removes it once the wipe worked, and keeps what an earlier Delete still owed", async () => {
    const { prisma, file } = makeDb("one-idea-note");
    const { a, b } = await seedIdeas(prisma);
    // The note as it stands when the idea's rows are about to go: a computer switched off from here on is finished later.
    let noteWhileDeleting: ReturnType<typeof readWipePending> | undefined;
    const real = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, "$transaction").mockImplementationOnce(((...args: unknown[]) => {
      noteWhileDeleting = readWipePending(file);
      return (real as (...a: unknown[]) => unknown)(...args);
    }) as typeof prisma.$transaction);
    await deleteIdea(prisma, a, { seen: await holdingsOf(prisma, a) }, { dataFile: file });
    expect(noteWhileDeleting).not.toBeNull();
    expect(existsSync(wipePendingFile(file))).toBe(false);

    // An earlier Delete's owed safety copy stays owed: this delete doesn't touch the backups folder.
    writeWipePending(file, { backups: ["dotami-before-restore-1760000000000.db"], receiptFolders: [], since: "2026-12-01T00:00:00.000Z" });
    await deleteIdea(prisma, b, { seen: await holdingsOf(prisma, b) }, { dataFile: file });
    expect(readWipePending(file)).toMatchObject({ backups: ["dotami-before-restore-1760000000000.db"], receiptFolders: [] });
  });

  it("puts the note back as it was when nothing was deleted (the counts changed), so it never owes copies the person didn't delete", async () => {
    const { prisma, file } = makeDb("one-idea-note-restored");
    const { a } = await seedIdeas(prisma);
    writeWipePending(file, { backups: ["dotami-before-restore-1760000000000.db"], receiptFolders: [], since: "2026-12-01T00:00:00.000Z" });
    const seen = { ...(await holdingsOf(prisma, a)), Figure: 7 };
    expect(await deleteIdea(prisma, a, { seen }, { dataFile: file })).toMatchObject({ status: "changed" });
    expect(readWipePending(file)).toMatchObject({ backups: ["dotami-before-restore-1760000000000.db"], since: "2026-12-01T00:00:00.000Z" });
    await prisma.venture.findUniqueOrThrow({ where: { id: a } });
    const clean = makeDb("one-idea-note-none");
    const ideas = await seedIdeas(clean.prisma);
    await deleteIdea(clean.prisma, ideas.a, { seen: { ...(await holdingsOf(clean.prisma, ideas.a)), Figure: 7 } }, { dataFile: clean.file });
    expect(existsSync(wipePendingFile(clean.file))).toBe(false);
  });
});

describe("DELETE /api/ventures/<id>", () => {
  type RouteModule = { DELETE: (request: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response> };
  let route: RouteModule;
  let db: ReturnType<typeof makeDb>;
  let ideas: Awaited<ReturnType<typeof seedIdeas>>;
  const previousUrl = process.env.DATABASE_URL;

  beforeAll(async () => {
    db = makeDb("one-idea-route");
    // The route builds its own client from DATABASE_URL when first imported.
    process.env.DATABASE_URL = db.url;
    route = (await import("@/app/api/ventures/[id]/route")) as unknown as RouteModule;
    ideas = await seedIdeas(db.prisma);
  }, 120_000);

  afterAll(async () => {
    await (await import("@/lib/prisma")).prisma.$disconnect();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  });

  afterEach(() => __resetRateLimitStateForTests());

  const del = (id: string, body: unknown, headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) =>
    route.DELETE(
      new Request(`http://localhost/api/ventures/${id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json", ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      { params: Promise.resolve({ id }) },
    );

  it("refuses anything that isn't DotAmi's own page (an agent, a script, another site), and deletes nothing", async () => {
    const seen = await holdingsOf(db.prisma, ideas.a);
    const callers: Record<string, string>[] = [{}, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "none" }, { "sec-fetch-site": "same-site" }];
    for (const headers of callers) {
      const res = await del(ideas.a, { seen }, headers);
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toMatch(/Only DotAmi's own window/);
    }
    expect(await db.prisma.venture.count()).toBe(3);
  });

  it("reads its body through the shared guard: not JSON, or too big, is refused", async () => {
    expect((await del(ideas.a, "not json")).status).toBe(400);
    expect((await del(ideas.a, { seen: {}, padding: "x".repeat(20_000) })).status).toBe(413);
    expect(await db.prisma.venture.count()).toBe(3);
  });

  it("is rate limited", async () => {
    const seen = await holdingsOf(db.prisma, ideas.a);
    const statuses: number[] = [];
    // An idea that isn't there is answered 404 each time: the limit counts every request, deleting or not.
    for (let i = 0; i < 12; i++) statuses.push((await del("no-such-idea", { seen })).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(404));
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it("answers 400 for a request that doesn't say what was seen, 404 for an idea that isn't there, and 409 with fresh counts when something changed", async () => {
    const seen = await holdingsOf(db.prisma, ideas.a);
    expect((await del(ideas.a, {})).status).toBe(400);
    expect((await del("no-such-idea", { seen })).status).toBe(404);
    const changed = await del(ideas.a, { seen: { ...seen, Figure: 9 } });
    expect(changed.status).toBe(409);
    expect(((await changed.json()) as { counts: Record<string, number> }).counts).toEqual(seen);
    expect(await db.prisma.venture.count()).toBe(3);
  });

  it("deletes the idea, says what went and what stayed, and gives the map's own id so the window can forget it", async () => {
    const res = await del(ideas.a, { seen: await holdingsOf(db.prisma, ideas.a) });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "deleted",
      scenarioSeedKey: ideas.aKey,
      deleted: { Venture: 1, VentureLink: 2 },
      kept: { Expense: { unlinked: 2 }, PersonStatement: { unlinked: 1 } },
      remindersCleared: true,
      wiped: true,
    });
    expect(await db.prisma.venture.findUnique({ where: { id: ideas.a } })).toBeNull();
    expect(await db.prisma.venture.count()).toBe(2);
  });

  describe("GET /api/ventures/<id>/holdings, the counts the first question shows", () => {
    type HoldingsModule = { GET: (request: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response> };
    const get = async (id: string) => {
      const { GET } = (await import("@/app/api/ventures/[id]/holdings/route")) as unknown as HoldingsModule;
      return GET(new Request(`http://localhost/api/ventures/${id}/holdings`), { params: Promise.resolve({ id }) });
    };

    it("answers the idea's name and the very counts the delete will check, and changes nothing", async () => {
      const before = await db.prisma.venture.count();
      const res = await get(ideas.b);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { name: string; holdings: Record<string, number> };
      const row = await db.prisma.venture.findUniqueOrThrow({ where: { id: ideas.b }, select: { name: true } });
      expect(body.name).toBe(row.name);
      expect(body.holdings).toEqual(await holdingsOf(db.prisma, ideas.b));
      expect(await db.prisma.venture.count()).toBe(before);
    });

    it("sends counts only: none of the person's words beyond the idea's name", async () => {
      const body = JSON.stringify(await (await get(ideas.b)).json());
      for (const words of [IDEA_WORDS, KEPT_WORDS, OTHER_WORDS]) expect(body).not.toContain(words);
    });

    it("answers 404 for an idea that isn't there, and 429 past 120 requests a minute", async () => {
      expect((await get("no-such-idea")).status).toBe(404);
      const statuses: number[] = [];
      for (let i = 0; i < 121; i++) statuses.push((await get(ideas.b)).status);
      expect(statuses.slice(0, 119).every((status) => status === 200)).toBe(true);
      expect(statuses[120]).toBe(429);
    });
  });
});
