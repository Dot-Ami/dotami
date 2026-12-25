import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { build } from "../pipeline/build.ts";
import { CONTRACTS, EXAMPLES, GRANTS, PAYMENTS, PEOPLE, TESTING, UNPLACED, inventedContract, writeInventedRecords } from "./helpers/invented-records.ts";

/** The whole pipeline on small invented files: who is named, what adds up, and which patterns are found. */
const work = mkdtempSync(path.join(tmpdir(), "civic-build-"));
const out = path.join(work, "a.db");
let db: DatabaseSync;
let quality: Awaited<ReturnType<typeof build>>;

beforeAll(async () => {
  writeInventedRecords(path.join(work, "raw"));
  quality = await build({ raw: path.join(work, "raw"), out, today: "2026-12-23", log: () => {} });
  db = new DatabaseSync(out, { readOnly: true });
});
afterAll(() => {
  db.close();
  rmSync(work, { recursive: true, force: true });
});

const all = <T>(sql: string, ...values: (string | number)[]) => db.prepare(sql).all(...values) as T[];
type LeadRow = { id: string; rule: string; vendor: string | null; buyer: string; facts: string; contracts: string };
const leads = () => all<LeadRow>("SELECT l.*, o.name vendor FROM lead l LEFT JOIN org o ON o.id = l.org_id ORDER BY rule, vendor, l.buyer");

describe("private people", () => {
  it("no private person's name is anywhere in the finished file, not even in a description", () => {
    const bytes = readFileSync(out).toString("latin1").toUpperCase();
    for (const name of [...PEOPLE, UNPLACED]) for (const word of name.split(" ")) expect(bytes.includes(word), word).toBe(false);
  });
  it("their payments still count, under the program", () => {
    expect(all("SELECT program, payments, cents FROM rest WHERE kind = 'people'")).toMatchObject([{ program: "IMAGINARY SCHOLARSHIP", payments: PEOPLE.length, cents: PEOPLE.length * 2500_00 }]);
  });
  it("a large payment to a name that reads like a person's is counted apart, still without the name", () => {
    expect(all("SELECT program, cents FROM rest WHERE kind = 'unsure'")).toMatchObject([{ program: "PRETEND SETTLEMENTS", cents: 150_000_00 }]);
  });
  it("a business keeps its name without its owner's", () => {
    expect(all<{ name: string }>("SELECT name FROM org WHERE name LIKE '%Whimsical%'")).toEqual([{ name: "Whimsical Day Home" }]);
  });
  it("no street address is stored", () => {
    expect(readFileSync(out).toString("latin1")).not.toMatch(/Pretend Street/i);
  });
});

describe("the money adds up", () => {
  it("every readable grant dollar lands in exactly one part", () => {
    const file = GRANTS.reduce((sum, g) => sum + (Number.isFinite(Number(g.Amount)) ? Math.round(Number(g.Amount) * 100) : 0), 0);
    const parts = quality.grantCents;
    expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(file);
    expect(parts.unnamed).toBe(5_030_000_00);
    expect(parts.small).toBe(400_00);
  });
  it("money that came back is subtracted, and shown as returned", () => {
    expect(all("SELECT cents, reversed_cents r FROM grant_total WHERE year = 2025 AND program = 'MADE-UP LITERACY'")).toMatchObject([{ cents: 200_000_00, r: -50_000_00 }]);
  });
  it("an exact repeat is dropped once, and unreadable rows are counted, not guessed", () => {
    expect(quality.rows.duplicates).toBe(1);
    expect(quality.rows.unreadable).toBe(2);
    expect(quality.rows.soleSource).toBe(CONTRACTS.length - 2);
  });
  it("a contract that looks entered twice is listed, marked, and added up once", () => {
    expect(quality.rows.mayRepeat).toBe(1);
    expect(all("SELECT repeat FROM contract WHERE number = 'EX830001' ORDER BY id")).toEqual([{ repeat: 0 }, { repeat: 1 }]);
    expect(all("SELECT sole_cents c, sole_count n FROM org WHERE name = 'Twice Entered Example Ltd.'")).toEqual([{ c: 40_000_00, n: 2 }]);
  });
  it("money moved inside the government is marked, so it can be left out", () => {
    expect(all("SELECT name FROM org WHERE public_body = 2")).toEqual([{ name: "Alberta School Foundation Fund" }]);
  });
  it("two organisations never share a name unless the page says they might be the same", () => {
    const pairs = all<{ a: number; b: number }>("SELECT a.id a, b.id b FROM org a JOIN org b ON b.id > a.id AND UPPER(b.name) = UPPER(a.name)");
    for (const { a, b } of pairs) expect(all("SELECT 1 FROM maybe_same WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)", a, b, b, a).length, `${a} and ${b}`).toBe(1);
  });
  it("a federal contract counts once at its latest value, however the supplier is spelled, and a price list not at all", () => {
    expect(all("SELECT cents, original_cents o, amendments a FROM federal ORDER BY cents DESC")).toMatchObject([{ cents: 150_000_00, o: 100_000_00, a: 1 }, { cents: 35_000_00, o: 20_000_00, a: 1 }, { cents: 20_000_00, a: 0 }, { cents: 20_000_00, a: 0 }]); // the last two were paid by card in two quarters
  });
  it("every dollar paid to suppliers is kept, once, whoever got it", () => {
    const file = PAYMENTS.reduce((sum, [, amount]) => sum + Math.round(amount * 100), 0);
    expect(Object.values(quality.paidCents).reduce((a, b) => a + b, 0)).toBe(file);
    expect(quality.paidCents).toMatchObject({ pooled: 9_033_000_50, people: 48_000_00 });
    expect(all("SELECT SUM(cents) c FROM (SELECT cents FROM paid UNION ALL SELECT cents FROM paid_other)")).toMatchObject([{ c: file }]);
  });
  it("a payment lands on the same organisation as its contracts, by department", () => {
    expect(all("SELECT p.buyer, p.year, p.cents FROM paid p JOIN org o ON o.id = p.org_id WHERE o.name = 'Fabricated Software Inc.' ORDER BY p.cents")).toMatchObject([
      { buyer: TESTING, year: 2025, cents: 20_000_00 },
      { buyer: EXAMPLES, year: 2025, cents: 640_000_25 },
    ]);
  });
  it("two spellings that differ only in capitals are one organisation", () => {
    expect(all("SELECT grants_cents g FROM org WHERE name = 'Invented Learning Society'")).toMatchObject([{ g: 310_000_00 }]);
  });
});

describe("patterns", () => {
  it("finds each planted pattern once, and nothing else", () => {
    expect(leads().map((l) => [l.rule, l.vendor ?? l.buyer])).toEqual([
      ["grew", "Growing Example Corp."],
      ["only-supplier-again", "Singular Widgets Inc."],
      ["outside-rules", "Fabricated Software Inc."],
      ["split", "Makebelieve Painting Ltd."],
      ["under-the-line", "All departments together"],
      ["under-the-line", TESTING],
      ["urgent-again", "Pretend Pumps Ltd."],
      ["urgent-long", TESTING],
      ["urgent-long", "Lengthy Example LLP"],
    ]);
  });
  it("asks one question of a department that booked five suppliers to the same month", () => {
    const programme = leads().find((l) => l.rule === "urgent-long" && l.buyer === TESTING)!;
    expect(programme.vendor).toBeNull();
    expect(JSON.parse(programme.facts)).toMatchObject({ suppliers: 5, count: 5 });
  });
  it("carries the rows behind it", () => {
    const grew = leads().find((l) => l.rule === "grew")!;
    expect(JSON.parse(grew.facts)).toMatchObject({ count: 1, originalCents: 70_500_00, addedCents: 200_000_00 });
    expect(all(`SELECT number FROM contract WHERE id IN (${JSON.parse(grew.contracts).join(",")})`)).toEqual([{ number: "EX300001" }, { number: "EX300001(a)" }]);
  });
  it("one contract and its amendments aren't several contracts, however the amendments are numbered", () => {
    expect(all("SELECT number, amendment FROM contract WHERE number LIKE 'EX510001%' ORDER BY id")).toEqual([
      { number: "EX510001", amendment: 0 },
      { number: "EX510001a", amendment: 1 },
      { number: "EX510001a", amendment: 1 },
      { number: "EX510001_01", amendment: 2 },
    ]);
  });
  it("a question keeps its address when the government adds rows above it", async () => {
    const raw = path.join(work, "raw2");
    writeInventedRecords(raw, { before: [inventedContract("Late Arrival Ltd.", "EX999999", 12000, "1/5/2024", "2/5/2024", "g", { department: EXAMPLES })] });
    await build({ raw, out: path.join(work, "b.db"), today: "2026-12-24", log: () => {} });
    const later = new DatabaseSync(path.join(work, "b.db"), { readOnly: true });
    const ids = (later.prepare("SELECT id FROM lead ORDER BY id").all() as { id: string }[]).map((l) => l.id);
    later.close();
    expect(ids).toEqual(leads().map((l) => l.id).sort());
  });
});

it("keeps public contacts for each riding, reading past the lines above the heading", () => {
  // The second phone column is the office in the riding. When it is blank, the Legislature office stands in.
  expect(all("SELECT riding, name, email, phone FROM mla ORDER BY riding")).toEqual([
    { riding: "Nowhere-East (invented)", name: "Wilhelmina Fictionworth", email: "nowhere.east@example.invalid", phone: "555-0199" },
    { riding: "Nowhere-West (invented)", name: "Fictional Member", email: "nowhere.west@example.invalid", phone: "555-0101" },
  ]);
});
