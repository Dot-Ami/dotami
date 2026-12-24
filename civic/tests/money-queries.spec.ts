import { rmSync } from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { build } from "../pipeline/build.ts";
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
