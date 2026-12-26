import { rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { build } from "../pipeline/build.ts";
import { charity, charityIncome, searchCharities, topGifts } from "../lib/charities/queries.ts";
import { MOST_COMPARED, between } from "../lib/money/between.ts";
import * as q from "../lib/money/queries.ts";
import { EXAMPLES, PERSON_FIRM, TESTING, writeInventedRecords } from "./helpers/invented-records.ts";

/** What the screens are given, on the invented records. */
// Set before anything is imported, because the file's path is read once.
const work = await vi.hoisted(async () => {
  const [{ mkdtempSync }, { tmpdir }, path] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = mkdtempSync(path.join(tmpdir(), "civic-queries-"));
  process.env.CIVIC_DB = path.join(dir, "a.db");
  return dir;
});

beforeAll(async () => {
  writeInventedRecords(path.join(work, "raw"));
  await build({ raw: path.join(work, "raw"), out: path.join(work, "a.db"), today: "2026-12-23", log: () => {} });
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("a charity search", () => {
  it("says so beside a figure that looks mistyped", () => {
    const [found] = searchCharities("000000001RR0001");
    expect(found).toMatchObject({ tooHigh: null, inThousands: false });
    const db = new DatabaseSync(path.join(work, "a.db"));
    const mark = (high: string | null) => db.prepare("UPDATE charity_year SET too_high = ? WHERE bn = ? AND ended = ?").run(high, found.bn, found.ended);
    mark("revenue");
    expect(searchCharities("000000001RR0001")).toMatchObject([{ tooHigh: "revenue" }]);
    mark(null);
    db.close();
  });
});

describe("totals", () => {
  it("a ministry's programs and the closing row add up to its headline, however short the list", () => {
    const { all } = q.grantParts(2025, EXAMPLES);
    for (const limit of [1, 3, 60]) {
      const { list, others } = q.programs(EXAMPLES, 2025, limit);
      expect(list.length).toBeLessThanOrEqual(limit);
      expect(list.reduce((sum, p) => sum + p.cents, 0) + others.cents, String(limit)).toBe(all.cents);
    }
  });
  it("money moved inside the government is known, and is part of what organisations got", () => {
    const parts = q.grantParts(2025);
    expect(parts.inside.cents).toBe(700_000_00);
    expect(parts.organisations.cents + parts.unnamed.cents + parts.people.cents + parts.unsure.cents + parts.small.cents).toBe(parts.all.cents);
  });
  it("a department's own list of years holds only years it has payments in", () => {
    expect(q.paidYears(TESTING)).toEqual([2025]);
    expect(q.paidYears("No Such Department")).toEqual([]);
  });
  it("supplier payments add up too", () => {
    const parts = q.paidParts(2025);
    expect(parts.organisations + parts.pooled + parts.people + parts.unsure + parts.small).toBe(parts.all);
  });
});

describe("a firm that carries a person's name", () => {
  it("comes last in a search, and the answer doesn't say why", () => {
    const found = q.searchOrganisations(PERSON_FIRM.split(" ")[1]);
    expect(found).toHaveLength(1);
    expect(Object.keys(found[0])).not.toContain("person_named");
  });
  it("isn't named in a ranked list", () => {
    const ranked = q.topRecipients({ year: 2025, publicBodies: true, limit: 50 });
    expect(ranked.some((o) => o.name === q.UNNAMED_FIRM && !o.slug)).toBe(true);
    expect(JSON.stringify(ranked)).not.toMatch(/glimmerstone/i);
  });
});

describe("a question about a department", () => {
  it("is offered in the department list, and lists the suppliers behind it", () => {
    expect(q.buyers()).toContain(TESTING);
    const found = q.leads({ rule: "urgent-long", buyer: TESTING })[0];
    expect(found.question).toMatch(/^Why did Testing give 5 suppliers urgent contracts/);
    expect(new Set(q.lead(found.id)!.contracts.map((c) => c.vendor)).size).toBe(5);
  });
});

describe("the federal company register", () => {
  it("shows the open one first, says how it was joined, and links to its official page", () => {
    const [open, closed] = q.organisation("fabricated-software")!.corporations;
    expect(open).toMatchObject({ number: "0000001", kind: "Company under federal law", stands: true, byName: true, reportsControl: true, page: "https://ised-isde.canada.ca/cc/lgcy/fdrlCrpDtls.html?corpId=0000001" });
    // an older company of the name was there before the first contract, so the newer date says nothing
    expect(open.dates).toBeNull();
    expect(closed).toMatchObject({ number: "0000009", stands: false, dates: null });
    expect(q.organisation("invented-learning-society")!.corporations).toMatchObject([{ number: "0000005", byName: false, reportsControl: false, secondName: expect.stringMatching(/apprentissage/i) }]);
  });
  it("says when a closed one stopped filing long before the money", () => {
    expect(q.organisation("faraway-federal")!.corporations).toMatchObject([{ number: "0000007", dates: expect.stringContaining("only shares the name") }, { number: "0000011", stands: false, dates: null }]);
    expect(q.organisation("growing-example")!.corporations).toMatchObject([{ dates: expect.stringContaining("after the first payment") }]);
    expect(q.organisation("tendered-pretend-roads")!.corporations).toMatchObject([{ dates: expect.stringContaining("within a year of its date") }]);
  });
  it("finds a charity's body by number, whatever its name", () => {
    expect(charity("000000002RR0001")!.corporations).toMatchObject([{ name: "Pretend Giving Canada", byName: false, says: expect.stringContaining("being closed by the register") }, { number: "0000010", kind: expect.stringContaining("its own Act"), city: null }, { number: "0000013" }]);
    expect(charity("000000003RR0002")!.corporations).toEqual([]);
  });
  it("gives a question the official page of a company still on the register, and never for a firm it doesn't name", () => {
    const about = (slug: string) => q.lead(q.leads().find((l) => l.vendorSlug === slug)!.id)!.federal;
    expect(about("fabricated-software")).toMatchObject({ page: expect.stringMatching(/corpId=0000001$/), byName: true, careful: expect.stringContaining("isn’t proof") });
    expect(about("growing-example")).toBeNull(); // merged away
    for (const l of q.leads().filter((l) => l.vendorSlug === null)) expect(q.lead(l.id)!.federal).toBeNull();
  });
});

describe("charities", () => {
  it("says what an empty list of gifts means, and doesn't call an unknown nothing", () => {
    const parish = charity("000000003RR0002")!;
    expect(parish.returns[0]).toMatchObject({ revenue: null, government: 500_00, inThousands: false });
    expect(parish.gaveNothing).toMatch(/add up to \$70 .* don’t list who got them/);
    expect(charity("000000001RR0001")!.gaveNothing).toBeNull();
    expect(charity("000000005RR0001")!.gotNothing).toMatch(/from an Alberta charity is in these files/); // not from Alberta, so its other gifts aren't here
  });
  it("leaves an amount that can't be right out of every total, and still shows it", () => {
    const learning = charity("000000001RR0001")!;
    expect(learning.gave).toMatchObject({ cents: 1_000_00, leftOut: 1 });
    expect(learning.gave.list.at(-1)).toMatchObject({ cents: 8_800_000_00, paidOut: 880_000_00 });
    expect(charity("000000002RR0001")!.got).toMatchObject({ cents: 1_000_00, leftOut: 1 });
    expect(topGifts(2023).map((g) => g.cents)).toEqual([100_000_00]);
  });
  it("shows both charities when a form gives one's number and another's name", () => {
    expect(charity("000000001RR0001")!.got.list.find((g) => g.formNames)).toMatchObject({ name: "Faraway Giving of Elsewhere", formNames: "The Pretend Giving Foundation", cents: 2_000_00 });
    expect(charity("000000002RR0001")!.underAnotherNumber).toEqual([{ bn: "000000001RR0001", name: "Invented Learning Society", cents: 2_000_00 }]);
  });
  it("a list sent separately is shown as one, and is never among the largest gifts", () => {
    expect(charity("000000002RR0001")!.gave.list.map((g) => g.name)).toContainEqual(expect.stringMatching(/sent separately, which isn’t published/));
    expect(topGifts(2024).map((g) => g.cents)).not.toContain(3_000_00);
  });
  it("leaves a return without a total out of the year's total, and counts it", () => {
    const income = charityIncome(2024, true)!;
    expect(income).toMatchObject({ noTotal: 1, revenue: 1_040_000_00 });
    const { federal, provincial, municipal, unsplit, receipted, charities, other } = income;
    expect(federal + provincial + municipal + unsplit + receipted + charities + other).toBe(income.revenue);
  });
});

describe("two organisations side by side", () => {
  const shared = (a: string, b: string) => between([a, b])![0].shared;
  it("says what they share, how many others share it, and the ordinary reason", () => {
    const found = shared("pretend-pumps", "singular-widgets");
    expect(found.map((s) => [s.kind, s.others])).toEqual([["same-day", 1], ["same-day", 9]]);
    for (const s of found) expect(s.but.length, s.text).toBeGreaterThan(20);
  });
  it("counts a gift only when our own checks trust the line", () => {
    const db = new DatabaseSync(path.join(work, "a.db"));
    const { id } = db.prepare("SELECT id FROM org WHERE slug = 'pretend-pumps'").get() as { id: number };
    db.prepare("UPDATE charity SET org_id = ? WHERE bn = '000000002RR0001'").run(id);
    const gifts = shared("invented-learning-society", "pretend-pumps").filter((s) => s.kind === "gift");
    // The $8.8 million line is ten times what its giver's own return paid out, so it is not here.
    expect(gifts.map((g) => [g.from, g.to, g.text.match(/\$[\d,]+/)![0]])).toEqual([["invented-learning-society", "pretend-pumps", "$1,000"], ["pretend-pumps", "invented-learning-society", "$300,000"]]);
    expect(gifts[1].text).toContain("associated with");
    db.prepare("UPDATE charity SET org_id = NULL WHERE bn = '000000002RR0001'").run();
    db.close();
  });
  it("compares every pair once, skips what isn't on record, and stops at a readable number", () => {
    expect(between(["pretend-pumps", "no-such-thing", "pretend-pumps"])).toEqual([]);
    expect(between(["pretend-pumps", "singular-widgets", "fabricated-software"])).toHaveLength(3);
    expect(between(q.searchOrganisations("example", 20).map((o) => o.slug))!.length).toBeLessThanOrEqual((MOST_COMPARED * (MOST_COMPARED - 1)) / 2);
  });
  it("gives no word on whether a name may be a person's", () => {
    expect(JSON.stringify(between(q.searchOrganisations("day home", 5).map((o) => o.slug).concat("pretend-pumps")))).not.toMatch(/person_named|maybe_person/);
  });
});
