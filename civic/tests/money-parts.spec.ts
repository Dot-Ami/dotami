import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { summarise, toMarkdown } from "../lib/money/case.ts";
import { CsvParser, cents, isoDate } from "../lib/money/csv.ts";
import { binomialTail } from "../lib/money/leads.ts";
import { named, neverSame, separateBodies } from "../lib/money/match.ts";
import { displayName, nameParts } from "../lib/money/names.ts";
import { nextSteps, requestDraft, type CaseFacts } from "../lib/money/next-steps.ts";
import { KindModel, namedAfterPerson, saysOrganisation, withoutPerson } from "../lib/money/recipient-kind.ts";
import { RULES, dollars, questionFor } from "../lib/money/rules.ts";
import { checkText } from "../lib/rules/moderation.ts";
import { departmentLetter, mlaLetter } from "../lib/say/letters.ts";
import { contractNumber, fiscalYear, followsOn, ministryName } from "../pipeline/build.ts";

describe("reading the files", () => {
  it("handles commas, quotes and line breaks inside a cell, split anywhere", () => {
    const text = 'a,"b, ""c""\r\nd",e\r\n1,2,3\r\n';
    for (let cut = 0; cut <= text.length; cut++) {
      const parser = new CsvParser();
      expect([...parser.push(text.slice(0, cut)), ...parser.push(text.slice(cut)), ...parser.end()]).toEqual([["a", 'b, "c"\r\nd', "e"], ["1", "2", "3"]]);
    }
  });
  it("reads money as whole cents and refuses anything else", () => {
    expect([cents("1,234.56"), cents("-0.10"), cents("$5"), cents(""), cents("n/a"), cents("1.2.3"), cents(".250")]).toEqual([123456, -10, 500, null, null, null, 25]);
  });
  it("reads the two date styles", () => {
    expect([isoDate("6/2/2015 12:00:00 AM"), isoDate("2026-09-30T00:00:00"), isoDate("soon")]).toEqual(["2015-06-02", "2026-09-30", null]);
  });
  it("names years and ministries one way", () => {
    expect([fiscalYear("2026 - 2027"), fiscalYear("2015"), fiscalYear("")]).toEqual([2026, 2015, null]);
    expect(ministryName("JOBS, ECONOMY & TRADE")).toBe("Jobs, Economy and Trade");
  });
});

describe("contract numbers", () => {
  it.each([
    ["ACS238035(a)", "ACS238035", true],
    ["CV2016-012 (A)", "CV2016012", true],
    ["ACS264533(a) CW2251440", "ACS264533", true],
    ["037488a", "037488", true],
    ["C11151/Amend 1", "C11151", true],
    ["C17152", "C17152", false],
    ["352010 (direct pay)", "352010DIRECTPAY", false],
    ["N/A", null, false],
    ["Standing Offer", null, false],
  ])("%s", (raw, base, amendment) => expect(contractNumber(raw)).toEqual({ base, amendment }));
  it("spots a follow-on only when the first contract is there", () => {
    expect(followsOn("ASB00100_01", new Set(["ASB00100"]))).toBe(true);
    expect(followsOn("ASB00100_01", new Set(["ASB00200"]))).toBe(false);
    expect(followsOn("PSC24-002", new Set(["PSC24"]))).toBe(false);
  });
});

describe("names", () => {
  it("cleans spellings to one key, and shows the calm version", () => {
    expect(nameParts("MCEXAMPLE YOUTH & COMMUNITY SERVICES ASSOC.").key).toBe(nameParts("McExample Youth and Community Service Association").key);
    expect(displayName("CITY OF NOWHERE FINANCE BRANCH TREASURY SECTION")).toBe("City of Nowhere");
    expect(displayName("PRETEND FUND OF ALBERTA (PFOA)")).toBe("Pretend Fund of Alberta (PFOA)");
    expect(displayName("McExample Ltd.")).toBe("McExample Ltd.");
  });
  it("never joins two numbered companies", () => {
    expect(neverSame(nameParts("111111 Alberta Ltd."), nameParts("222222 Alberta Ltd."))).toBe(true);
    expect(neverSame(nameParts("111111 Alberta Ltd."), nameParts("111111 Alberta Limited"))).toBe(false);
  });
  it("never joins branches in two places, or two kinds of body, however alike the names", () => {
    const apart = (a: string, b: string) => separateBodies(named(a), named(b));
    expect(apart("Pretend Association of Calgary", "Pretend Association of Lethbridge")).toBe(true);
    expect(apart("Invented Central Alberta Shelter Society", "Invented Calgary Shelter Society")).toBe(true);
    expect(apart("Pretend River First Nation", "Pretend River Metis Nation Association")).toBe(true);
    expect(apart("The Board of Governors of Nowhere College", "The Board of Governors University of Nowhere")).toBe(true);
    expect(apart("Pretend Association of Calgary", "Pretend Association - Calgary Office")).toBe(false);
    expect(apart("Pretend Society of Edmonton", "Pretend Society of Edmonton and District")).toBe(false);
  });
  it("the hard vetoes cost few of the pairs that two careful readers called the same", () => {
    const pairs = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", "gold-pairs.json"), "utf8")) as { a: string; b: string; same: boolean }[];
    const same = pairs.filter((p) => p.same);
    const vetoed = same.filter((p) => neverSame(nameParts(p.a), nameParts(p.b)));
    expect(vetoed.length / same.length).toBeLessThan(0.05);
  });
  it("the pairs hold organisation names only: no postal code, no city, no person after a c/o or in brackets", () => {
    const text = readFileSync(path.join(import.meta.dirname, "fixtures", "gold-pairs.json"), "utf8");
    expect(text).not.toMatch(/postal|city[AB]/i);
    expect(text).not.toMatch(/\b[A-Z]\d[A-Z] ?\d[A-Z]\d\b/);
    for (const p of JSON.parse(text) as { a: string; b: string }[]) expect(Object.keys(p)).toEqual(["a", "b", "same"]);
  });
  it("takes the person out of a business name, and leaves businesses alone", () => {
    expect(withoutPerson("Wimplethorpe, Tobias o/a Whimsical Day Home", null)).toBe("Whimsical Day Home");
    expect(withoutPerson("Whimsical Day Home Trade Name of Tobias Wimplethorpe", null)).toBe("Whimsical Day Home");
    expect(withoutPerson("Tobias Wimplethorpe o/a Whimsical Wonders", null)).toBe("Whimsical Wonders");
    expect(withoutPerson("Pretend Fund c/o Tobias Wimplethorpe", null)).toBe("Pretend Fund");
    expect(withoutPerson("123456 Alberta Ltd. o/a Pretend Cleaning Services", null)).toBe("123456 Alberta Ltd. o/a Pretend Cleaning Services");
  });
  it("spots a firm named after a person", () => {
    const first = "ZEPHYRINE TOBIAS MARGOLOTTA OSWIN PERPETUA LUDOVIC".split(" ");
    const last = "QUILLFEATHER WIMPLETHORPE PENNYWHISK BRACKLETHWAITE".split(" ");
    const things = "PRAIRIE SUMMIT NORTHERN PIPELINE HARVEST CASCADE".split(" ");
    const kinds = "WELDING SOFTWARE DRILLING PAVING".split(" ");
    const model = KindModel.train(Array.from({ length: 40 }, () => [...first.flatMap((f) => last.map((l) => ({ name: `${f} ${l}`, organisation: false }))), ...things.flatMap((t) => kinds.map((k) => ({ name: `${t} ${k}`, organisation: true })))]).flat());
    expect(namedAfterPerson("Tobias Quillfeather Consulting Ltd.", model)).toBe(true);
    expect(namedAfterPerson("Prairie Paving Ltd.", model)).toBe(false);
    expect(saysOrganisation("ZEPHYRINE QUILLFEATHER")).toBe(false);
  });
});

it("works out the odds of a lopsided split", () => {
  expect(binomialTail(0, 10, 0.5)).toBeCloseTo(1);
  expect(binomialTail(10, 10, 0.5)).toBeCloseTo(1 / 1024);
  expect(binomialTail(6, 10, 0.5)).toBeCloseTo(0.376953, 5);
});

describe("what the app says about a pattern", () => {
  const rules = Object.values(RULES);
  const facts = (rule: CaseFacts["rule"]): CaseFacts => ({ rule, buyer: "Examples", vendor: "Pretend Ltd.", numbers: ["EX100001"], years: "2024-25", about: rule === "under-the-line" ? "department" : "vendor" });
  const lead = { buyer: "Examples", cents: 90_000_00, yearFrom: 2024, yearTo: 2024, facts: { count: 2, originalCents: 60_000_00, addedCents: 90_000_00, days: 700, below: 20, above: 2 } };

  it("every rule has its test, ordinary reasons, records to ask for and a source", () => {
    for (const r of rules) {
      expect(r.ordinary.length, r.id).toBeGreaterThanOrEqual(2);
      expect(r.ask.length, r.id).toBeGreaterThanOrEqual(2);
      expect(r.citations.length, r.id).toBeGreaterThanOrEqual(1);
      for (const c of r.citations) expect(c.url).toMatch(/^https?:\/\//);
    }
  });
  it("never states wrongdoing, in any rule, question, step or letter", () => {
    const said = rules.flatMap((r) => {
      const question = questionFor({ ...lead, rule: r.id }, "Pretend Ltd.");
      const steps = nextSteps(facts(r.id));
      return [r.name, r.why, r.test, ...r.ordinary, ...r.ask, question, requestDraft(facts(r.id)), departmentLetter({ buyer: "Examples", question, numbers: ["EX100001"] }), ...steps.flatMap((s) => [s.title, s.how, s.settles.clears, s.settles.deepens, ...s.ifStuck])];
    });
    for (const text of [...said, mlaLetter({ subject: "x", amount: "$1", detail: "" })]) expect(checkText(text).filter((f) => f.kind === "accusation"), text).toEqual([]);
  });
  it("asks the department, and every question is a question", () => {
    for (const r of rules) {
      const question = questionFor({ ...lead, rule: r.id }, "Pretend Ltd.");
      expect(question).toContain("Examples");
      expect(question.endsWith("?")).toBe(true);
      expect(question).not.toMatch(/undefined|NaN/);
    }
  });
  it("every step says what would clear it and what to do when stuck, and the last one hands over", () => {
    for (const r of rules) {
      const steps = nextSteps(facts(r.id));
      expect(steps.at(-1)!.id).toBe("hand-over");
      expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
      for (const s of steps) {
        expect(s.settles.clears && s.settles.deepens && s.ifStuck.length, s.id).toBeTruthy();
        expect(s.how, s.id).not.toMatch(/undefined|for \.|\.\./);
      }
    }
  });
  it("a case that finds an ordinary reason says the question may be answered", () => {
    const steps = nextSteps(facts("split"));
    expect(summarise(steps, {})).toMatch(/^Nothing checked yet/);
    expect(summarise(steps, { ask: { state: "clears", note: "" } })).toMatch(/ordinary reason/);
    expect(summarise(steps, { row: { state: "deepens", note: "" }, ask: { state: "deepens", note: "" }, request: { state: "deepens", note: "" } })).toMatch(/hand it to someone/);
    const text = toMarkdown({ question: "Why?", rows: ["Row 2"], ordinary: RULES.split.ordinary, steps, notes: { ask: { state: "clears", note: "They sent the file." } }, on: "2026-12-23" });
    expect(text).toContain("not a finding that anyone did wrong");
    for (const reason of RULES.split.ordinary) expect(text).toContain(reason);
    expect(text).toContain("They sent the file.");
  });
  it("writes money the way people say it", () => {
    expect([dollars(74_550_00), dollars(1_234_567_00), dollars(50_162_000_000_00), dollars(-5_00), dollars(999_999_999_00)]).toEqual(["$74,550", "$1.23 million", "$50.2 billion", "−$5", "$1 billion"]);
  });
});
