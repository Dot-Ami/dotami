import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { summarise, toMarkdown } from "../lib/money/case.ts";
import { aboutBodies, corporationKind, corporationStatus, datesBeside, firstPaid, readCorporation, townIn } from "../lib/money/corporations.ts";
import { CsvParser, cents, isoDate, readCsv } from "../lib/money/csv.ts";
import { type Contract, binomialTail, findLeads } from "../lib/money/leads.ts";
import { MatchModel, WordWeights, join, named, neverSame, separateBodies } from "../lib/money/match.ts";
import { displayName, nameParts, schoolBoard, tokens } from "../lib/money/names.ts";
import { type Gift, type Return, charityNumber, readGift, readReturn } from "../lib/charities/read.ts";
import { listKey, mayShowOther, sameListName, splitNames } from "../lib/further/lists.ts";
import { inThousands, tooHigh, withoutRepeats } from "../pipeline/charities.ts";
import { nonprofitStatus, readNonprofits, sameBody, sameCompany } from "../lib/money/registers.ts";
import { nextSteps, pointTo, requestDraft, whichContracts, type CaseFacts } from "../lib/money/next-steps.ts";
import { KindModel, namedAfterPerson, saysOrganisation, withoutPerson } from "../lib/money/recipient-kind.ts";
import { PersonWords, carriesPersonsName, giftName, isInstitution, isPersonsName, mayListUnpaid, mayBeAPerson, mayName, oneProfessional, storedDescription, storedName, storedNumber, withoutAddress } from "../lib/money/private.ts";
import { RULES, contextFor, dollars, isFormer, luckLine, ordinaryFor, questionFor } from "../lib/money/rules.ts";
import { checkText } from "../lib/rules/moderation.ts";
import { departmentLetter, mlaLetter } from "../lib/say/letters.ts";
import { contractNumber, fiscalYear, isPublicBody, latestFederal, oneLanguage, followsOn, ministryName, Ministries } from "../pipeline/build.ts";

import { readXlsx } from "../lib/money/xlsx.ts";
import { CORPORATIONS, xlsx } from "./helpers/invented-records.ts";

describe("two languages run together", () => {
  it("keeps the first name, and leaves other names alone", () => {
    expect(oneLanguage("PRETEND CANADA LIMITEDPRETEND CANADA LIMITEE")).toBe("PRETEND CANADA LIMITED");
    expect(oneLanguage("IMAGINARY INC.IMAGINARY CANADA INC.")).toBe("IMAGINARY INC.");
    expect(oneLanguage("MADE UP WORKS INC.MADE UP TRAVAUX INC.")).toBe("MADE UP WORKS INC.");
    expect(oneLanguage("PRETEND FOUNDATION OF PRETEND TOWN")).toBe("PRETEND FOUNDATION OF PRETEND TOWN");
  });
});

describe("reading a spreadsheet", () => {
  const read = (rows: (string | number)[][]) => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "civic-xlsx-")), "a.xlsx");
    writeFileSync(file, xlsx(rows));
    try {
      return readXlsx(file);
    } finally {
      rmSync(path.dirname(file), { recursive: true });
    }
  };
  it("gives back every cell in its column, with marks like & as they were", () => {
    expect(read([["Payee Name", "Amount"], ["PRETEND & SONS <TEST>", 12.5], ["", 3]])).toEqual([["Payee Name", "Amount"], ["PRETEND & SONS <TEST>", "12.5"], ["", "3"]]);
  });
  it("refuses a file that isn't one", () => {
    expect(() => readXlsx(import.meta.filename)).toThrow(/not a zip/);
  });
});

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
    expect(ministryName('"PRETEND,EXAMPLES AND TESTS')).toBe("Pretend, Examples and Tests");
    const ministries = new Ministries();
    for (const name of ["PRETEND,EXAMPLESANDTESTS", "Pretend, Examples and Tests"]) ministries.learn(name);
    expect(ministries.name("PRETEND,EXAMPLESANDTESTS")).toBe("Pretend, Examples and Tests");
  });
});

describe("contract numbers", () => {
  it.each([
    ["ACS238035(a)", "ACS238035", true],
    ["CV2016-012 (A)", "CV2016012", true],
    ["ACS264533(a) CW2251440", "ACS264533", true],
    ["037488a", "037488", true],
    ["C11151/Amend 1", "C11151", true],
    ["F17-051-A02", "F17051", true],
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
    expect(displayName("P.q. Pretend")).toBe("P.Q. Pretend");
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
    expect(apart("Pretend Kids Foundation (Calgary)", "PRETEND KIDS FOUNDATION (EDMONTON)")).toBe(true);
    expect(apart("Pretend Kids Foundation (Calgary)", "Pretend Kids Foundation")).toBe(false);
    expect(apart("Pretend Haircare Ltd. (Okotoks)", "Pretend Haircare Ltd. (Lethbridge)")).toBe(false); // one company, two shops
    expect(sameBody("Pretend Kids Foundation (Calgary)", "PRETEND KIDS FOUNDATION (EDMONTON)")).toBe(false);
    expect(apart("Pretend Association of Calgary", "Pretend Association - Calgary Office")).toBe(false);
    expect(apart("Pretend Society of Edmonton", "Pretend Society of Edmonton and District")).toBe(false);
  });
  it("never joins a town, a county or a college to another body in the same place", () => {
    const apart = (a: string, b: string) => separateBodies(named(a), named(b));
    expect(apart("Pretend River County", "Pretend River Disability Services Association")).toBe(true);
    expect(apart("Town of Nowhere", "Nowhere Veterinary Services Ltd.")).toBe(true);
    expect(apart("Nowhere College", "College Child Care Society of Nowhere")).toBe(true);
    expect(apart("Town of Nowhere", "The Town of Nowhere")).toBe(false);
  });
  it("reads initials written with dots, spaces or neither as one word, and leaves AB for Alberta alone", () => {
    expect(nameParts("P.R.T. PRETEND SERVICES INC.").key).toBe(nameParts("P R T Pretend Services Inc.").key);
    expect(nameParts("PRT Pretend Services Inc.").key).toBe(nameParts("P.R.T. Pretend Services Inc.").key);
  });
  it("knows a company by its own name when it is written with its trade name", () => {
    expect(nameParts("WHIMSICAL WIDGETS TRADE NAME OF 111111 ALBERTA LTD.").also).toBe(nameParts("111111 Alberta Ltd.").key);
    const names = ["111111 Alberta Ltd.", "WHIMSICAL WIDGETS TRADE NAME OF 111111 ALBERTA LTD.", "222222 Alberta Ltd."].map((n) => named(n));
    // A model that is never sure, so only the names themselves can join anything.
    const groups = join(names, new MatchModel(Array(9).fill(0), -20, Array(9).fill(0), Array(9).fill(1)), new WordWeights(names.map((n) => n.parts))).leader;
    expect(groups[0]).toBe(groups[1]);
    expect(groups[2]).not.toBe(groups[0]);
  });
  it("the same names give the same model, in whatever order they are learned", () => {
    const pairs = Array.from({ length: 60 }, (_, i) => ({ x: [i % 2, (i * 7) % 5], same: i % 2 === 1 }));
    const [a, b] = [MatchModel.train(pairs), MatchModel.train([...pairs].reverse())];
    for (const x of [[0, 1], [1, 3]]) expect(a.probability(x)).toBeCloseTo(b.probability(x), 8);
  });
  it("the hard vetoes cost few of the pairs that two AI readers called the same", () => {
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
    expect(withoutPerson("Pretend Fund care of Tobias Wimplethorpe", null)).toBe("Pretend Fund");
    expect(withoutPerson("DAY CARE OF NOWHERE", null)).toBe("DAY CARE OF NOWHERE");
    expect(withoutPerson("Pretend Pipers (Canada) LLP", null)).toBe("Pretend Pipers (Canada) LLP");
    expect(withoutPerson("Whimsical Wonders Ltd. (Tobias Wimplethorpe)", null)).toBe("Whimsical Wonders Ltd.");
    expect(withoutPerson("123456 Alberta Ltd. o/a Pretend Cleaning Services", null)).toBe("123456 Alberta Ltd. o/a Pretend Cleaning Services");
  });
  it("takes out several owners, and an owner's name run on after the business", () => {
    expect(withoutPerson("Whimsical Farms Trade Name of Tobias Wimplethorpe, Zephyrine Quillfeather and Oswin Pennywhisk", null)).toBe("Whimsical Farms");
    expect(withoutPerson("Tobias Wimplethorpe doing business as Whimsical Wonders", null)).toBe("Whimsical Wonders");
    const unsure = { probability: () => 0.1 } as unknown as KindModel;
    const sure = { probability: () => 0.9 } as unknown as KindModel;
    expect(withoutPerson("WHIMSICAL FARMS LTD WIMPLETHORPE TOBIAS", unsure)).toBe("WHIMSICAL FARMS LTD");
    expect(withoutPerson("WHIMSICAL DAY CARE CENTRE DR TOBIAS WIMPLETHORPE", unsure)).toBe("WHIMSICAL DAY CARE CENTRE");
    expect(withoutPerson("WHIMSICAL FARMS LTD PRETEND PRAIRIE", sure)).toBe("WHIMSICAL FARMS LTD PRETEND PRAIRIE");
    expect(withoutPerson("PRETEND CENTRE OF NOWHERE EAST", unsure)).toBe("PRETEND CENTRE OF NOWHERE EAST");
    expect(withoutPerson("PRETEND CENTRE FOR WIDGETS", unsure)).toBe("PRETEND CENTRE FOR WIDGETS");
  });
  it("a surname left over after two people isn't kept as if it were a business", () => {
    expect(withoutPerson("Tobias Quillfeather and Zephyrine Quillfeather - Wimplethorpe", null)).toBe("Tobias Quillfeather and Zephyrine Quillfeather - Wimplethorpe");
  });
  it("knows a school board by its old name, its new one and the cut-off one, and keeps the Catholic one apart", () => {
    const board = (name: string) => schoolBoard(tokens(name).filter((w) => w !== "THE" && w !== "OF"))?.join(" ");
    expect(board("Nowhere School District No. 19")).toBe("NOWHERE SCHOOL DIVISION");
    expect(board("The Nowhere School Division")).toBe("NOWHERE SCHOOL DIVISION");
    expect(board("The Board of Trustees of the Nowhere Roman Catholic Separate School Division")).toBe("NOWHERE CATHOLIC SCHOOL DIVISION");
    expect(board("The Nowhere Roman Catholic Sep")).toBe("NOWHERE CATHOLIC SCHOOL DIVISION");
    expect(board("Nowhere School Parents Association")).toBeUndefined();
  });
  it("spots a firm named after a person", () => {
    const first = "ZEPHYRINE TOBIAS MARGOLOTTA OSWIN PERPETUA LUDOVIC".split(" ");
    const last = "QUILLFEATHER WIMPLETHORPE PENNYWHISK BRACKLETHWAITE".split(" ");
    const things = "PRAIRIE SUMMIT NORTHERN PIPELINE HARVEST CASCADE".split(" ");
    const kinds = "WELDING SOFTWARE DRILLING PAVING".split(" ");
    const model = KindModel.train(Array.from({ length: 40 }, () => [...first.flatMap((f) => last.map((l) => ({ name: `${f} ${l}`, organisation: false }))), ...things.flatMap((t) => kinds.map((k) => ({ name: `${t} ${k}`, organisation: true })))]).flat());
    expect(namedAfterPerson("Tobias Quillfeather Consulting Ltd.", model)).toBe(true);
    expect(namedAfterPerson("Prairie Paving Ltd.", model)).toBe(false);
    expect(namedAfterPerson("S.I. Systems Ltd.", model)).toBe(false); // initials alone aren't a name
    // written into the database and read back, it judges the same way
    const again = KindModel.fromText(model.toText());
    expect(["Tobias Quillfeather Consulting Ltd.", "Prairie Paving Ltd.", "The Quillfeather Family Trust", "Dr. Oswin Pennywhisk", "Summit Software Corp."].map((name) => mayBeAPerson(name, again))).toEqual([true, false, true, true, false]);
    expect(saysOrganisation("ZEPHYRINE QUILLFEATHER")).toBe(false);
    // a trade the lists didn't know, two owners, four names, a trust with more words
    for (const name of ["Tobias Quillfeather Architect Ltd.", "Tobias Quillfeather Physiotherapy Inc.", "Tobias Quillfeather and Oswin Pennywhisk Holdings Inc.", "Zephyrine Tobias Oswin Quillfeather", "Oswin Pennywhisk Revocable Living Trust"]) expect(mayBeAPerson(name, model), name).toBe(true);
    // whoever does the work, written in front of the university that is paid
    expect(withoutPerson("TOBIAS QUILLFEATHER UNIVERSITY OF NOWHERE", model)).toBe("UNIVERSITY OF NOWHERE");
    expect(withoutPerson("DR. TOBIAS QUILLFEATHER, THE UNIVERSITY OF NOWHERE", model)).toBe("THE UNIVERSITY OF NOWHERE");
    expect(withoutPerson("PRAIRIE HARVEST UNIVERSITY OF NOWHERE", model)).toBe("PRAIRIE HARVEST UNIVERSITY OF NOWHERE");
  });
});

describe("what may be stored", () => {
  const people = Array.from({ length: 60 }, (_, i) => `${i % 2 ? "TOBIAS" : "ZEPHYRINE"} ${["QUILLFEATHER", "WIMPLETHORPE", "PENNYWHISK"][i % 3]}`);
  const judge = { model: null, words: new PersonWords([...people, ...people], ["PRAIRIE PAVING LTD", "WIDGETCO LTD"]) };
  const allowed = (raw: string) => mayName(raw, storedName(raw, judge), saysOrganisation(storedName(raw, judge)), false, judge);

  it("money held for someone doesn't name them, but may name an organisation", () => {
    expect(allowed("PRETEND LAW LLP IN TRUST FOR TOBIAS WIMPLETHORPE")).toBe(false);
    expect(allowed("PRETEND LAW LLP IN TRUST")).toBe(true);
    expect(allowed("PRETEND LAW LLP IN TRUST FOR INVENTED LEARNING SOCIETY")).toBe(true);
  });
  it("a trade word beside a full name isn't enough to make it an organisation", () => {
    expect(allowed("TOBIAS WIMPLETHORPE CONSULTING")).toBe(false);
    expect(allowed("DR ZEPHYRINE QUILLFEATHER CLINIC")).toBe(false);
    expect(allowed("PRAIRIE PAVING LTD")).toBe(true);
  });
  it("one surname on its own isn't an organisation, even when the model thinks so, unless a lot of money went to it", () => {
    const vouched = (raw: string, large = false) => mayName(raw, storedName(raw, judge), true, large, judge);
    expect(vouched("WIMPLETHORPE")).toBe(false);
    expect(vouched("WIMPLETHORPE", true)).toBe(true);
    expect(vouched("VANDERQUILL")).toBe(false); // seen nowhere else, so nothing says it's a company
    expect(vouched("WIDGETCO")).toBe(true);
  });
  it("initials and a surname read as a person, with or without dots", () => {
    expect(judge.words.names("T.W. WIMPLETHORPE")).not.toBeNull();
    expect(judge.words.names("T W WIMPLETHORPE")).not.toBeNull();
    expect(judge.words.names("PRAIRIE PAVING")).toBeNull();
  });
  it("a name that is only an address isn't kept, and a bracket after a legal form goes", () => {
    expect(withoutAddress("1234 56 STREET / NOWHERE")).toBe("");
    expect(withoutAddress("PRETEND SHOES LTD. (WEST END STORE 12)")).toBe("PRETEND SHOES LTD.");
    expect(withoutAddress("PRETEND (1986) LTD.")).toBe("PRETEND (1986) LTD.");
  });
  it("knows one professional's own corporation, whatever it is called", () => {
    expect(["T Wimplethorpe Professional Corporation", "T Wimplethorpe Prof. Corp", "Wimplethorpe Professional Medical Corporation"].map(oneProfessional)).toEqual([true, true, true]);
    expect(["Pretend Professional Services Ltd.", "Invented Corporation"].map(oneProfessional)).toEqual([false, false]);
  });
  it("takes out street addresses, postal codes and phone numbers, and leaves names with numbers in them", () => {
    expect(withoutAddress("PRETEND SHOES - 10235 101 STREET NW")).toBe("PRETEND SHOES");
    expect(withoutAddress("PRETEND SHOES (204 18 AVE N - NOWHERE)")).toBe("PRETEND SHOES");
    expect(withoutAddress("PRETEND SHOES T0T 0T0")).toBe("PRETEND SHOES");
    expect(withoutAddress("(555) 555-0100")).toBe("");
    expect(withoutAddress("124 STREET BUSINESS ASSOCIATION")).toBe("124 STREET BUSINESS ASSOCIATION");
    expect(withoutAddress("PRETEND LEGION BRANCH 271 ST ALBERT")).toBe("PRETEND LEGION BRANCH 271 ST ALBERT");
  });
  it("a description never names a person, a lawsuit or a phone number", () => {
    expect(storedDescription("Advice from Tobias Wimplethorpe", "g", judge)).toMatch(/^Not shown here/);
    expect(storedDescription("Smithereen v. The Province", "j", judge)).toMatch(/^Legal services/);
    expect(storedDescription("Fatality Inquiry", "j", judge)).toBe("Fatality Inquiry");
    expect(storedDescription("Pretend line, call 555-555-0100", "g", judge)).toBe("Pretend line, call (phone number)");
  });
  it("a contract number gives away neither a withheld name nor a phone number", () => {
    expect(storedNumber("2016QUILLFEATHER01", "Zephyrine Quillfeather", null)).toBe("2016…01");
    // The name is shown without its owner, so the owner mustn't be left in the number either.
    expect(storedNumber("2016WIMPLETHORPE01", "Tobias Wimplethorpe o/a Whimsical Wonders", "Whimsical Wonders")).toBe("2016…01");
    expect(storedNumber("555-555-0100", "Pretend Ltd.", "Pretend Ltd.")).toBe("(not shown: a phone number)");
    expect(storedNumber("EX100001", "Pretend Ltd.", "Pretend Ltd.")).toBe("EX100001");
  });
  it("a society or a village called after someone isn't one person", () => {
    expect(carriesPersonsName("Tobias Wimplethorpe Consulting Ltd.", judge)).toBe(true);
    expect(carriesPersonsName("Tobias Wimplethorpe Memorial Society", judge)).toBe(false);
    expect(carriesPersonsName("Tobias Wimplethorpe Counselling Centre Ltd.", judge)).toBe(true); // a company can call itself a centre
    expect(carriesPersonsName("Summer Village of Tobias Wimplethorpe", judge)).toBe(false);
    for (const name of ["Government of Tobias Wimplethorpe", "RCMP Tobias Wimplethorpe Division", "MD of Tobias Wimplethorpe No 1", "Conseil Tobias Wimplethorpe"]) expect(carriesPersonsName(name, judge), name).toBe(false);
  });
  it("a society named after a private person isn't listed unless public money put it in the records", () => {
    for (const name of ["FRIENDS OF TOBIAS WIMPLETHORPE SOCIETY", "WIMPLETHORPE, TOBIAS MEMORIAL FUND", "TOBIAS WIMPLETHORPE LTD."]) expect(mayListUnpaid(name, judge), name).toBe(false);
    for (const name of ["NOWHERE GARDENING SOCIETY", "PRETEND SKATING CLUB OF NOWHERE", "INVENTED WIDGETCO SOCIETY"]) expect(mayListUnpaid(name, judge), name).toBe(true);
  });
  it("a common given name and then a word companies don't use reads as an owner's name, whatever the trade", () => {
    for (const name of ["Tobias Vanderquill Sound Inc.", "Tobias Q. Vanderquill Whittling Ltd.", "Dr. Zephyrine Vanderquill Inc."]) expect(carriesPersonsName(name, judge), name).toBe(true);
    for (const name of ["Widgetco Sound Inc.", "Tobias 2000 Ltd.", "Tobias Ltd."]) expect(carriesPersonsName(name, judge), name).toBe(false);
    // a rarer given name counts only when companies hardly use it
    const rarer = { model: null, words: new PersonWords(Array.from({ length: 12 }, (_, i) => `${i % 2 ? "MARGOLOTTA" : "BUFFLE"} NAME${"ABCDEFGHIJKL"[i]}`).flatMap((n) => [n, n]), ["BUFFLE FEEDS LTD", "BUFFLE TOYS LTD", "BUFFLE INC"]) };
    expect(["Margolotta Vanderquill Whittling Ltd.", "Buffle Vanderquill Whittling Ltd."].map((name) => carriesPersonsName(name, rarer))).toEqual([true, false]);
  });
});

describe("names no single rule catches", () => {
  const people = Array.from({ length: 60 }, (_, i) => `${i % 2 ? "TOBIAS" : "ZEPHYRINE"} ${["QUILLFEATHER", "WIMPLETHORPE", "PENNYWHISK"][i % 3]}`);
  const judge = { model: null, words: new PersonWords([...people, ...people], ["PRAIRIE PAVING LTD", "WIDGETCO LTD"]) };

  it("keeps the company and drops the private people paid with it", () => {
    expect(storedName("PRETEND FARMS LTD. AND WIMPLETHORPE TOBIAS", judge)).toBe("PRETEND FARMS LTD.");
    expect(storedName("TOBIAS WIMPLETHORPE AND 1234567 ALBERTA LTD.", judge)).toBe("1234567 ALBERTA LTD.");
    // a firm of two names stays whole
    expect(storedName("PRETEND SUPPLY LTD. AND INVENTED SERVICES INC.", judge)).toBe("PRETEND SUPPLY LTD. AND INVENTED SERVICES INC.");
  });
  it("sees a person in a middle initial, a doctor's title or a surname that is also a trade", () => {
    for (const name of ["Tobias Q Vanderquill Whittling Ltd.", "Drs. T. Vanderquill and O. Pennywhisk Inc.", "T.J. Vanderquill & Associates"]) expect(carriesPersonsName(name, judge), name).toBe(true);
    // "DR" and a lone A, N or I also stand in firms' names. Only a word many companies use says so: a rare surname isn't one.
    const trades = { model: null, words: new PersonWords([...people, ...people], ["SKETCHING", "WOBBLING"].flatMap((w) => Array.from({ length: 10 }, (_, i) => `${w} ${"ABCDEFGHIJ"[i]}CO LTD`))) };
    for (const name of ["DR Sketching Ltd.", "Corner Tobias N Wobbling Ltd."]) expect(carriesPersonsName(name, trades), name).toBe(false);
    for (const name of ["Dr. Vanderquill Ltd.", "Dr. O. Vanderquill Sketching Ltd.", "Drs. Sketching Ltd.", "Corner Tobias N Vanderquill Ltd."]) expect(carriesPersonsName(name, trades), name).toBe(true);
    expect(mayName("TOBIAS Q BANK", "TOBIAS Q BANK", true, false, judge)).toBe(false);
    expect(mayName("TOBIAS Q WIMPLETHORPE", "TOBIAS Q WIMPLETHORPE", true, false, judge)).toBe(false);
    expect(mayName("TOBIAS J R WIMPLETHORPE", "TOBIAS J R WIMPLETHORPE", true, false, judge)).toBe(false);
    expect(mayName("PRETEND EVENTS S.A. DE C.V.", "PRETEND EVENTS S.A. DE C.V.", true, false, judge)).toBe(true);
    const spanish = { model: null, words: new PersonWords(Array.from({ length: 60 }, () => "SA DE"), []) };
    expect(mayName("Pretend Events S.A. de C.V.", "Pretend Events S.A. de C.V.", true, false, spanish)).toBe(true);
  });
  it("shows a gift's receiver only when the name is plainly a body's", () => {
    const shown = (name: string) => giftName(name, judge, () => false);
    for (const name of ["Tobias Wimplethorpe", "Pastor Tobias through Pretend Mission Church", "University of Nowhere Tobias Wimplethorpe", "Zephyrine Quillfeather Cancer Society", "Friends of Tobias Q Wimplethorpe Society"]) expect(shown(name), name).toBeNull();
    for (const name of ["Pretend Skating Club", "University of Nowhere", "Pretend Cancer Society", "Tobias Cancer Society", "University of Nowhere San Tobias"]) expect(shown(name), name).toBe(name);
  });
  it("knows a charity registered under one person's name from a body", () => {
    expect(["Tobias Wimplethorpe", "Tobias Q Wimplethorpe"].map((n) => isPersonsName(n, judge)).includes(true)).toBe(true);
    for (const name of ["Tobias Wimplethorpe Society", "Prairie Paving"]) expect(isPersonsName(name, judge), name).toBe(false);
  });
  it("doesn't take a legion or a diocese for somebody's firm, unless it is a company", () => {
    expect(["Tobias Legion", "Diocese of Nowhere"].map(isInstitution)).toEqual([true, true]);
    expect(["Tobias Lodge Ltd.", "Pretend Paving"].map(isInstitution)).toEqual([false, false]);
  });
});

describe("public bodies", () => {
  it("a town, a college and a health body are, a company with one of those words in its name isn't", () => {
    expect(["Town of Nowhere", "Nowhere College", "Alberta Health Services"].map(isPublicBody)).toEqual([true, true, true]);
    expect(["Pretend Health Services Ltd.", "Imaginary College of Hair Inc.", "Make-Believe County Farms Ltd."].map(isPublicBody)).toEqual([false, false, false]);
  });
});

it("a federal amendment beats the original it amends, even when the file lists the original after it", () => {
  const report = (instrument_type: string, contract_value: string, reporting_period = "2024-2025-Q1") => ({ procurement_id: "FED-9", vendor_name: "Pretend Ltd.", contract_date: "2024-05-01", owner_org: "ex", original_value: "100", contract_value, instrument_type, reporting_period });
  expect(latestFederal([report("A", "150"), report("C", "100")])).toMatchObject([{ cents: 150_00 }]);
  expect(latestFederal([report("C", "100"), report("A", "150")])).toMatchObject([{ cents: 150_00 }]);
  // paid by card: each quarter is its own money, and a quarter reported again is still one
  const card = (contract_date: string, value: string, period: string) => ({ ...report("C", value, period), contract_date, comments_en: "Acquisition card transaction(s) against a contractual arrangement." });
  expect(latestFederal([card("2024-04-04", "100", "2024-2025-Q1"), card("2024-07-05", "30", "2024-2025-Q2"), card("2024-07-05", "40", "2024-2025-Q3")]).map((c) => c.cents)).toEqual([100_00, 40_00]);
  expect(latestFederal([report("A", "175", "2024-2025-Q2"), report("A", "150")])).toMatchObject([{ cents: 175_00 }]);
});

describe("the split test leaves alone what the file itself explains", () => {
  const contract = (n: number, over: Partial<Contract> = {}): Contract => ({ id: n, row: n + 1, number: `EX${n}`, base: `EX${n}00`, amendment: false, followOn: false, buyer: "Examples", orgId: 1, vendor: "Pretend Ltd.", start: `2024-06-0${n}`, end: "2024-12-31", cents: 50_000_00, services: "Pretend network line", reason: "g", year: 2024, humanServices: false, ...over });
  const splits = (...list: Contract[]) => findLeads(list).filter((l) => l.rule === "split").length;
  it("finds two parts of one job", () => expect(splits(contract(1), contract(2))).toBe(1));
  it("not when the reasons given differ", () => expect(splits(contract(1), contract(2, { reason: "h" }))).toBe(0));
  it("not when each line has its own site ID", () => expect(splits(contract(1, { services: "Pretend network line UID1001" }), contract(2, { services: "Pretend network line UID1002" }))).toBe(0));
  it("not beside an open contract over the line for the same work", () => expect(splits(contract(1), contract(2), contract(3, { cents: 90_000_00 }))).toBe(0));
  it("not when one is probably the other entered twice", () => expect(splits(contract(1), contract(2, { repeat: true }))).toBe(0));
});

it("works out the odds of a lopsided split", () => {
  expect(binomialTail(0, 10, 0.5)).toBeCloseTo(1);
  expect(binomialTail(10, 10, 0.5)).toBeCloseTo(1 / 1024);
  expect(binomialTail(6, 10, 0.5)).toBeCloseTo(0.376953, 5);
});

describe("what the app says about a pattern", () => {
  const rules = Object.values(RULES);
  const facts = (rule: CaseFacts["rule"]): CaseFacts => ({ rule, buyer: "Examples", vendor: "Pretend Ltd.", numbers: ["EX100001"], dated: [], years: "2024-25", about: rule === "under-the-line" ? "department" : "vendor" });
  const lead = { buyer: "Examples", cents: 90_000_00, yearFrom: 2024, yearTo: 2024, facts: { count: 2, originalCents: 60_000_00, addedCents: 90_000_00, days: 700, below: 20, above: 2, occasions: 3 } };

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
      return [r.name, r.why, r.test, ...r.ordinary, ...r.ask, question, requestDraft(facts(r.id)), departmentLetter({ buyer: "Examples", question, which: whichContracts({ numbers: ["EX100001"], dated: [] }) }), ...steps.flatMap((s) => [s.title, s.how, s.settles.clears, s.settles.deepens, ...s.ifStuck])];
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
    // The government's record matching ours is where a question starts, not something unexplained.
    expect(summarise(steps, { row: { state: "deepens", note: "" } })).toMatch(/^So far: the government's record says the same\. Next:/);
    expect(summarise(steps, { row: { state: "deepens", note: "" }, ask: { state: "deepens", note: "" } })).toMatch(/1 still unexplained\. Next:/);
    expect(summarise(steps, { ask: { state: "clears", note: "" }, request: { state: "waiting", note: "" } })).not.toMatch(/question is answered/);
    expect(summarise(steps, { row: { state: "deepens", note: "" }, ask: { state: "deepens", note: "" }, request: { state: "deepens", note: "" } })).toMatch(/hand it to someone/);
    const text = toMarkdown({ question: "Why?", rows: ["Row 2"], ordinary: RULES.split.ordinary, steps, notes: { ask: { state: "clears", note: "They sent the file." } }, on: "2026-12-23" });
    expect(text).toContain("not a finding that anyone did wrong");
    for (const reason of RULES.split.ordinary) expect(text).toContain(reason);
    expect(text).toContain("They sent the file.");
  });
  it("a register search never counts as an answer or as something unexplained", () => {
    const steps = nextSteps(facts("split"));
    expect(summarise(steps, { lobbying: { state: "deepens", note: "" }, donations: { state: "deepens", note: "" }, registry: { state: "deepens", note: "" } })).toMatch(/^So far: 3 dates for the timeline\. Next:/);
    expect(summarise(steps, { lobbying: { state: "clears", note: "" } })).toMatch(/1 search found nothing/);
  });
  it("no step looks into a small firm that carries its owner's name", () => {
    const registry = (federal: CaseFacts["federal"]) => nextSteps({ ...facts("split"), federal }).find((s) => s.id === "registry")!;
    const company = registry({ page: "https://federal.example/1", reportsControl: true });
    expect(company).toMatchObject({ link: { url: "https://federal.example/1" }, how: expect.stringMatching(/isn't proof.*really controls.*merger/) });
    expect(registry({ page: "https://federal.example/1", reportsControl: false }).how).not.toMatch(/controls/); // a non-profit has nobody to report
    expect(registry(null).link!.url).toMatch(/alberta\.ca/);
    const steps = nextSteps({ ...facts("split"), vendor: "a small firm", hidden: true });
    expect(steps.map((s) => s.id)).toEqual(["row", "tender", "ask", "request", "audit", "hand-over"]);
  });
  it("a contract with no usable number is pointed to by its date and amount", () => {
    const point = pointTo([{ number: "EX100001", start: "2024-05-01", cents: 50_000_00 }, { number: "N/A", start: "2024-06-01", cents: 60_000_50 }, { number: "2016…01", start: "2024-07-01", cents: 1_00 }]);
    expect(point.numbers).toEqual(["EX100001"]);
    expect(point.dated).toHaveLength(2);
    expect(point.dated[0]).toContain("$60,000.50");
    expect(whichContracts(point)).toHaveLength(3);
    const many = Array.from({ length: 30 }, (_, i) => `EX${100 + i}`);
    for (const number of many) expect(requestDraft({ ...facts("grew"), numbers: many })).toContain(number);
  });
  it("says when the count is no more than luck would give", () => {
    const luck = { about: 13, from: 9, to: 17 };
    expect(luckLine(16, luck)).toMatch(/the count itself means nothing/);
    expect(luckLine(33, luck)).toMatch(/some of these 33 are likely coincidence/);
  });
  it("a question about every department goes to the one that keeps the list", () => {
    expect(requestDraft({ ...facts("under-the-line"), about: "everyone" })).toContain("To: Access to Information office, Service Alberta and Red Tape Reduction");
  });
  it("says so when a department no longer exists", () => {
    expect([isFormer("Health"), isFormer("Municipal Affairs"), isFormer("All departments together")]).toEqual([true, false, false]);
    expect(requestDraft({ ...facts("split"), buyer: "Health" })).toContain("renamed or split up");
  });
  it("adds an ordinary reason only when the rows support it", () => {
    const rows = (reason: string) => [{ buyer: "Examples", number: "1", start: "2024-01-01", reason }];
    expect(ordinaryFor("split", rows("g"))[0]).toMatch(/already claimed an exception/);
    expect(ordinaryFor("split", rows("z"))).toEqual(RULES.split.ordinary);
    expect(contextFor("outside-rules", [{ buyer: "Municipal Affairs", number: "AEM0000", start: "2016-05-10", reason: "z" }])).toMatch(/wildfire/);
    expect(contextFor("outside-rules", rows("z"))).toBeNull();
    expect(contextFor("outside-rules", [{ ...rows("z")[0], start: "2014-05-01" }])).toMatch(/before the April 2015 policy/);
  });
  it("writes money the way people say it", () => {
    expect([dollars(74_550_00), dollars(1_234_567_00), dollars(50_162_000_000_00), dollars(-5_00), dollars(999_999_999_00)]).toEqual(["$74,550", "$1.23 million", "$50.2 billion", "−$5", "$1 billion"]);
  });
});

describe("Canada's sanctions and terrorist lists", () => {
  it("takes two names for the same only when every word agrees, the legal ending too", () => {
    for (const [asked, listed] of [["Invented Arms Limited", "INVENTED ARMS LTD."], ["Инвентед Армс", "ИНВЕНТЕД АРМС"], ["ООО Инвентед", "OOO Инвентед"], ["P.J.S.C. Invented", "PJSC Invented"], ["Invented Arms and Co", "Invented Arms & Company"]]) {
      expect(listKey(asked), asked).toBe(listKey(listed));
      expect(sameListName(asked, listed), asked).toBe("same");
    }
    expect(sameListName("Invented Arms", "Invented Arms Ltd.")).toBe("ending");
    // an ordinary firm with one everyday word in common, or another ending, isn't said to have a listed body's name
    for (const [asked, listed] of [["Pretend Corp.", "The Pretend"], ["Pretend Corporation", "Pretend"], ["Three Pretend Services Ltd.", "Three Pretend Services Co. (T.P.S. Co.)"]]) expect(sameListName(asked, listed), asked).toBeNull();
  });
  it("cuts a list of other names only where each half is a name", () => {
    const others = (text: string, oneWord = false) => splitNames(text, { oneWord }).others;
    expect(others("Invented Front (also known as IF, Invented Front Command and INVF)").map((o) => [o.name, o.printed])).toEqual([["Invented Front Command and INVF", "Invented Front Command and INVF"], ["Invented Front Command", "Invented Front Command"], ["INVF", "INVF"]]);
    // half of what may be one name can be looked up, and is shown as the regulation prints it
    expect(others("Invented Front (also known as Unity and Holy Struggle)").filter((o) => o.name === "Unity").map((o) => o.printed)).toEqual(["Unity and Holy Struggle"]);
    // "Research" is an everyday word, and "Nowhere" only one out of the main name
    expect(others("Invented Institute (also known as Institute of Pretending and Research)").map((o) => o.name)).not.toContain("Research");
    expect(others("Relief for the Invented – Nowhere (also known as Relief Invented and Nowhere)").map((o) => o.name)).not.toContain("Nowhere");
  });
  it("finds a body by the name before its brackets, and by what is in them", () => {
    const names = (text: string, oneWord = false) => splitNames(text, { oneWord }).others.map((o) => o.name);
    expect(names("Quill (Harakat Quillfeather) (“Pretend Resistance Movement”)", true)).toEqual(["Quill", "Harakat Quillfeather", "Pretend Resistance Movement"]);
    expect(names("Invented Workers Party (IWP)")).toEqual(["Invented Workers Party", "IWP"]);
    // a place, a legal ending, and a bracket in the middle aren't names
    expect(names("Pretend Works (Nowhere)")).toEqual(["Pretend Works"]);
    expect(names("Pretend Bank (JSC)")).toEqual(["Pretend Bank"]);
    expect(names("Pretend Bank (Nowhere) JSC")).toEqual([]);
    for (const o of splitNames("Invented Workers Party (IWP)").others) expect(o).toMatchObject({ own: true, printed: "Invented Workers Party (IWP)" });
  });
  it("shows a group's name even when it honours a person, and never a person's own", () => {
    const person = () => true;
    expect(["Tobias Wimplethorpe Brigades", "Wimplethorpe Trading Ltd."].map((n) => mayShowOther(n, person))).toEqual([true, true]);
    expect(mayShowOther("Tobias Wimplethorpe", person)).toBe(false);
    // the words for "helpers", "movement" and "group" in other languages; alone, "Ansar" is also a person's name
    for (const name of ["Harakat Wimplethorpe", "Ansar al-Quill", "Jama’at Quill", "Groupe Quillfeather", "Organización Quillfeather"]) expect(mayShowOther(name, person), name).toBe(true);
    for (const name of ["Ansar", "Tobias al-Quill", "Ansarov Tobias"]) expect(mayShowOther(name, person), name).toBe(false);
  });
  it("reads two everyday spellings as one, and passes over a leading The", () => {
    expect(listKey("Al Qaeda")).toBe(listKey("Al-Qaida"));
    expect(sameListName("Al Qaeda", "Al Qaida")).toBe("same");
    expect(sameListName("al-Shabab", "Al Shabaab")).toBe("same");
    expect(sameListName("Pretend Tigers of Nowhere", "The Pretend Tigers of Nowhere")).toBe("same");
  });
});

describe("the province's list of non-profits", () => {
  it("joins only bodies with the same name, and never a society with a company", () => {
    expect(sameBody("Pretend Care Soc.", "PRETEND CARE SOCIETY")).toBe(true);
    expect(sameBody("Pretend Care Ltd.", "PRETEND CARE LIMITED")).toBe(true);
    expect(sameBody("Pretend Care", "PRETEND CARE LTD.")).toBe(true); // the records often leave the ending off
    for (const [ours, theirs] of [["Pretend Care Ltd.", "PRETEND CARE"], ["Pretend Care Inc.", "PRETEND CARE LTD."], ["Pretend Care Society", "PRETEND CARE ASSOCIATION"], ["Nowhere School Division", "NOWHERE PUBLIC SCHOOLS BAND SOCIETY"]]) expect(sameBody(ours, theirs), `${ours} / ${theirs}`).toBe(false);
  });
  it("doesn't take a part of a larger body for the whole", () => {
    for (const [ours, theirs] of [["Pretend Care Society", "PRETEND CARE SOCIETY (LETHBRIDGE REGION)"], ["Pretend Care Society", "PRETEND CARE SOCIETY (NOVA SCOTIA DIVISION)"], ["Pretend Care Society", "PRETEND CARE SOCIETY (NORTHERN BRANCH)"], ["Pretend Care Society (Chapter 4)", "PRETEND CARE SOCIETY"], ["Pretend Care Society", "PRETEND CARE SOCIETY (NF) INC."], ["Pretend Care Society (Calgary)", "PRETEND CARE SOCIETY (CANADA)"], ["Pretend Care Society (Calgary)", "PRETEND CARE SOCIETY (OTTAWA)"]]) expect(sameBody(ours, theirs), `${ours} / ${theirs}`).toBe(false);
    for (const [ours, theirs] of [["Pretend Care Society", "PRETEND CARE SOCIETY (PCS)"], ["Pretend Care Society", "PRETEND CARE SOCIETY (ALBERTA)"], ["Pretend Care Society (Calgary)", "PRETEND CARE SOCIETY (CALGARY)"], ["Pretend Care Society (Calgary)", "PRETEND CARE SOCIETY (1979)"]]) expect(sameBody(ours, theirs), `${ours} / ${theirs}`).toBe(true);
  });
  it("stops when the columns change, and says what a status means", () => {
    expect(() => readNonprofits([["Kind", "Name"]])).toThrow(/columns have changed/);
    expect(nonprofitStatus("Struck")).toMatchObject({ stands: false });
    expect(nonprofitStatus("Start")).toMatchObject({ stands: true });
    expect(nonprofitStatus("Something New")).toEqual({ says: "Something New", stands: null });
  });
});

describe("the federal company register", () => {
  const line = CORPORATIONS["active-cbca"][0] as Record<string, string>;
  it("reads a line, and stops when a column is gone", () => {
    expect(readCorporation(line)).toEqual({ number: "0000001", bn: null, names: ["Fabricated Software Inc."], law: "Canada Business Corporations Act", status: "Active", since: "2024-03-01", filed: 2026, city: "NOWHERE", province: "AB" });
    expect(readCorporation({ ...line, "Business number (BN)": "0" })!.bn).toBeNull();
    expect(readCorporation({ ...line, Status: "" })).toBeNull();
    const { "Status Detail": _, ...short } = line;
    expect(() => readCorporation(short)).toThrow(/no column called Status Detail/);
  });
  it("needs every word of a name to agree, capitals or not, and doesn't take one branch for another", () => {
    for (const [ours, theirs] of [["Pretend Works (Canada) Inc.", "PRETEND WORKS (CANADA) INC."], ["Pretend Works (East) Ltd.", "PRETEND WORKS (EAST) LIMITED"], ["Pretend Care Agency", "Pretend Care Agency (PCA)"], ["Pretend Care Agency", "PRETEND CARE AGENCY (1932)"], ["Pretend Care Agency", "PRETEND CARE AGENCY (CANADA)"], ["PRETEND CARE AGENCY (PCA)", "Pretend Care Agency"], ["Pretend Guards (Calgary)", "Pretend Guards"], ["PRETENDS CARE LTD", "Pretend's Care Ltd."], ["Tsuut' Ina Pretend Council", "Tsuut'ina Pretend Council"]])
      expect(sameCompany(ours, theirs), `${ours} / ${theirs}`).toBe(true);
    for (const [ours, theirs] of [["Pretend Works (Canada) Inc.", "PRETEND WORKS INC."], ["Pretend Works Inc.", "PRETEND WORKS LTD."], ["Pretend Guards", "Pretend Guards (Great Lakes)"], ["Pretend Guards (Calgary)", "Pretend Guards (Great Lakes)"], ["Pretend Guards of Canada", "PRETEND GUARDS OF CANADA (CITY OF NOWHERE AND SOMEWHERE COUNTY)"], ["Pretend Guards (Calgary)", "Pretend Guards (OTTAWA)"], ["Pretend Guards", "PRETEND GUARDS (NOWHERE)"], ["Nowhere School Division", "NOWHERE SCHOOL DIVISION"]])
      expect(sameCompany(ours, theirs), `${ours} / ${theirs}`).toBe(false);
  });
  it("reads a town, and never a suite or a postal code as one", () => {
    expect(["TORONTO 1", "MONTREAL 125", "100 Mile House", "Bighorn No. 8", "RM OF NOWHERE NO. 487", "Pretend Reserve #142, 1", "Unity", "Port Pretend"].map(townIn)).toEqual(["TORONTO", "MONTREAL", "100 Mile House", "Bighorn No. 8", "RM OF NOWHERE NO. 487", "Pretend Reserve", "Unity", "Port Pretend"]);
    expect(["T0T 0T0", "T0T0T0", "SUITE 1200", "Suite 12", "Unit B", "P.O. Box 12", "C.P. 1234 Ailleurs", "123", ""].map(townIn)).toEqual(Array(9).fill(null));
  });
  it("says only what fits the bodies shown", () => {
    const body = { byName: true, reportsControl: true, stands: true, status: "Active" };
    expect(aboutBodies([body])).toEqual({ officialPage: expect.stringMatching(/25% or more.*blank there doesn’t show/), careful: expect.stringMatching(/name isn’t proof.*“Open” means on paper/) });
    // nobody has to say who controls a company that is gone, and nothing here is open
    const gone = aboutBodies([{ ...body, stands: false, status: "Inactive - Amalgamated" }]);
    expect(gone.officialPage).not.toMatch(/25%/);
    expect(gone.careful).not.toMatch(/Open|closing day/);
    expect(aboutBodies([{ ...body, status: "Active - Dissolution Pending (non-compliance)" }]).careful).not.toMatch(/“Open”/);
    expect(aboutBodies([{ ...body, byName: false, stands: false, status: "Dissolved for non-compliance" }]).careful).toMatch(/^The date is.*no closing day/);
  });
  it("says what a status and a law are, and shows one it doesn't know as written", () => {
    expect(corporationStatus("Active - Dissolution Pending (non-compliance)").stands).toBe(true);
    expect(corporationStatus("Inactive - Discontinued")).toMatchObject({ stands: false, says: expect.stringContaining("may still exist") });
    expect(corporationStatus("Something New")).toEqual({ says: "Something New", stands: null });
    expect(corporationKind("More than 1 Act Applicable")).toBe("Body under federal law");
    expect(corporationKind("Canada Cooperatives Act")).toBe("Co-operative under federal law");
    expect(corporationKind("Special Act of Parliament")).toBe("Body set up by its own Act of Parliament");
  });
  it("points at a date only when it is worth a look, and gives the ordinary reason with it", () => {
    const open = (since: string) => ({ since, filed: 2026, stands: true, status: "Active", byName: true });
    const on = (day: string) => ({ day, exact: true });
    const gone = (since: string, filed: number | null, status = "Dissolved for non-compliance") => ({ since, filed, stands: false, status, byName: true });
    expect(datesBeside(open("2024-03-01"), on("2024-05-01"))).toMatch(/came 61 days after its date, 1 March 2024\..*all the time/);
    expect(datesBeside(open("2024-05-01"), on("2024-05-01"))).toMatch(/came on its date, 1 May 2024/);
    expect(datesBeside(open("2024-06-01"), on("2024-05-01"))).toMatch(/^Its date, 1 June 2024, is after the first payment.*merger/);
    expect(datesBeside(open("2020-01-01"), on("2024-05-01"))).toBeNull();
    expect(datesBeside(open("2014-03-01"), on("2014-05-01"))).toBeNull(); // the files start in April 2014, so it may have been paid before
    expect(datesBeside(open("2024-03-01"), null)).toBeNull();
    // the Blue Book gives a fiscal year, so a dated contract in or after that year may not be the first payment
    expect(firstPaid("2024-05-01", null)).toEqual({ day: "2024-05-01", exact: true });
    expect(firstPaid("2024-05-01", 2025)).toEqual({ day: "2024-05-01", exact: true });
    expect(firstPaid("2025-05-01", 2025)).toEqual({ day: "2025-05-01", exact: false });
    expect(firstPaid("2026-05-01", 2025)).toEqual({ day: "2026-03-31", exact: false });
    expect(firstPaid(null, 2025)).toEqual({ day: "2026-03-31", exact: false });
    expect(firstPaid(null, null)).toBeNull();
    // with only the fiscal year known, no number of days is made up
    expect(datesBeside(open("2024-04-10"), { day: "2025-03-31", exact: false })).toMatch(/came within a year of its date/);
    // an older one of the name was there before the money, so a newer date is a merger's
    expect(datesBeside(open("2024-06-01"), on("2024-05-01"), true)).toBeNull();
    expect(datesBeside(gone("1980-01-01", 1990), on("2024-05-01"))).toMatch(/last yearly filing.*only shares the name/);
    expect(datesBeside(gone("1980-01-01", null), on("2024-05-01"))).toMatch(/no yearly filing.*only shares the name/);
    expect(datesBeside(gone("2023-01-01", null), on("2024-05-01"))).toBeNull();
    expect(datesBeside({ ...open("1980-01-01"), filed: 1990 }, on("2024-05-01"))).toBeNull();
    // the reason given fits how it ended, and one joined by number isn't another body
    expect(datesBeside(gone("1980-01-01", 1990), on("2024-05-01"))).toMatch(/carried on under another law or name\.$/);
    expect(datesBeside(gone("1980-01-01", 1990, "Inactive - Amalgamated"), on("2024-05-01"))).toMatch(/already merged or moved\.$/);
    expect(datesBeside({ ...open("2024-06-01"), byName: false }, on("2024-05-01"))).not.toMatch(/different/);
  });
});

describe("a file kept compressed", () => {
  it("reads the same as one that isn't, and stops on one cut short", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "civic-gz-"));
    const read = async (name: string, bytes: Buffer) => {
      writeFileSync(path.join(dir, name), bytes);
      const rows = [];
      for await (const row of readCsv(path.join(dir, name))) rows.push(row);
      return rows;
    };
    try {
      const text = Buffer.from(`\uFEFFa,b\r\n1,"é, 2"\r\n${"x,y\r\n".repeat(50_000)}`);
      const plain = await read("a.csv", text);
      expect(plain).toHaveLength(50_001);
      expect(plain[0]).toEqual({ a: "1", b: "é, 2" });
      expect(await read("a.csv.gz", gzipSync(text))).toEqual(plain);
      const packed = gzipSync(text);
      await expect(read("b.csv.gz", packed.subarray(0, packed.length - 20))).rejects.toThrow();
      await expect(read("c.csv.gz", gzipSync(Buffer.from("a\r\nQu\xe9bec\r\n", "latin1")))).rejects.toThrow(); // not UTF-8
      await expect(readCsv(path.join(dir, "missing.csv.gz")).next()).rejects.toThrow(/ENOENT/);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe("the federal charity files", () => {
  it("reads a charity number however it was typed, and nothing else as one", () => {
    for (const typed of ["123456789RR0001", "123456789 rr0001", "12345 6789 RR 0001", "123456789"]) expect(charityNumber(typed), typed).toBe("123456789RR0001");
    for (const typed of ["", "123456789RP0001", "12345678RR0001", "n/a", "123456789RR001"]) expect(charityNumber(typed), typed).toBeNull();
  });
  it("doesn't take a note on the form for the name of who got the money", () => {
    const named = (name: string) => readGift({ BN: "123456789RR0001", FPE: "2024-12-31", "Donee BN": "", "Donee Name": name, Associated: "N", "Total Gifts": "5", "Gifts in Kind": "" })?.toName;
    for (const note of ["Provided Seperately", "See attached list", "VARIOUS", "n/a"]) expect(named(note), note).toBe("");
    for (const name of ["Nanton Foodbank", "Otherside Theatre", "Attachment Parenting Society"]) expect(named(name), name).toBe(name);
  });
  it("tells a list sent separately from a gift to nobody named", () => {
    const apart = (name: string) => readGift({ BN: "123456789RR0001", FPE: "2024-12-31", "Donee BN": "", "Donee Name": name, Associated: "N", Province: "Alberta", "Total Gifts": "5", "Gifts in Kind": "" })!;
    expect(["Provided Seperately", "See attached list", "various", "Nanton Foodbank"].map((name) => apart(name).sentApart)).toEqual([true, true, false, false]);
    expect(apart("x").toProvince).toBe("AB");
  });
  const year = (ended: number, revenue: number | null, spent: number | null, assets: number | null) => ({ bn: "1", ended: `${ended}-12-31`, revenue: revenue && revenue * 100, spent: spent && spent * 100, assets: assets && assets * 100 }) as Return;
  it("says returns look written in thousands when a run of years is a thousand times below the years beside it", () => {
    const run = [2014, 2015, 2016, 2017, 2018].map((y) => year(y, 1_900_000 + y, 1_800_000 + y, 5_000_000 + y));
    const right = [2019, 2020].map((y) => year(y, 1_950_000_000, 1_850_000_000, 5_100_000_000));
    expect([...inThousands([...run, ...right])].map((r) => r.ended)).toEqual(expect.arrayContaining(run.map((r) => r.ended)));
    expect(inThousands([...run, ...right]).size).toBe(5);
    // written that way after years that weren't, whatever order they come in
    expect([...inThousands([year(2021, 1_900_000, 1_800_000, 5_000_000), ...right])].map((r) => r.ended)).toEqual(["2021-12-31"]);
  });
  it("doesn't say so of a charity that starts small, winds down or has one odd figure", () => {
    for (const [what, ...years] of [
      ["starts small", year(2015, 500, 1, 1), year(2016, 20_000, 9_000, 30_000), year(2024, 500_000, 400_000, 900_000)],
      ["starts with one large gift", year(2020, 5_000, 1_000, 4_000), year(2021, 6_000_000, 40_000, 5_900_000)],
      ["winds down", year(2020, 9_000_000, 8_000_000, 20_000_000), year(2021, 9_000, 7_900_000, 12_000)],
      ["one odd figure", year(2020, 9_000_000, 8_000_000, 20_000_000), year(2021, 9_000, 8_100_000, 20_100_000)],
      ["small charities, whatever the jump", year(2020, 100, 90, 200), year(2021, 100_000, 90_000, 200_000)],
    ] as [string, ...Return[]][]) expect(inThousands(years).size, what).toBe(0);
  });
  it("says a figure looks far too high only when nothing else in the return bears it out", () => {
    const steady = [2020, 2021, 2023].map((y) => year(y, 300_000, 290_000, 400_000));
    const high = (r: Return) => [...tooHigh([...steady, r])].map(([found, what]) => [found.ended.slice(0, 4), what]);
    expect(high(year(2022, 112_000_000, 300_000, 410_000))).toEqual([["2022", "revenue"]]);
    expect(high(year(2022, 300_000, 290_000, 40_000_000))).toEqual([["2022", "assets"]]);
    // a windfall that was spent, one that was kept, and a figure too small to change what anyone would conclude
    // a debt forgiven and a building sold bring in money on paper that is neither spent nor kept
    const owing = (r: Return, debts: number) => ({ ...r, debts: debts * 100 });
    expect([...tooHigh([owing(year(2021, 60_000, 60_000, 1_700_000), 1_680_000), owing(year(2022, 1_700_000, 60_000, 1_700_000), 0)]).values()]).toEqual([]);
    expect([...tooHigh([year(2021, 300_000, 290_000, 9_000_000), year(2022, 4_000_000, 290_000, 4_500_000)]).values()]).toEqual([]);
    for (const real of [year(2022, 9_000_000, 8_900_000, 410_000), year(2024, 9_000_000, 290_000, 9_100_000), year(2022, 900_000, 1_000, 410_000)]) expect(high(real)).toEqual([]);
  });
  it("leaves out gifts listed twice only when that brings the list to what the return says", () => {
    const gift = (to: string, dollars: number) => ({ from: "1", to, toName: "", cents: dollars * 100, goods: 0 }) as Gift;
    const twice = [gift("2", 500), gift("3", 300), gift("2", 500), gift("3", 300)];
    expect(withoutRepeats(twice, 800_00)).toHaveLength(2);
    expect(withoutRepeats(twice, 1_600_00)).toHaveLength(4); // two equal gifts to one charity can be real
    expect(withoutRepeats(twice, 1_000_00)).toHaveLength(4); // and here leaving them out settles nothing
    expect(withoutRepeats(twice, 0)).toHaveLength(4);
  });
  it("counts goods given when no total is, and says an amount is unknown when the form does", () => {
    const line = { BN: "123456789RR0001", FPE: "2024-12-31", "Donee BN": "", "Donee Name": "Nanton Foodbank", Associated: "N", "Total Gifts": "", "Gifts in Kind": "40" };
    expect(readGift(line)).toMatchObject({ cents: 40_00, goods: 40_00 });
    const books = Object.fromEntries(["BN", "FPE", "4700", "4540", "4550", "4560", "4565", "4570", "4510", "4500", "5100", "5050", "5045", "5040"].map((line) => [line, ""]));
    const filed = (over: Record<string, string>) => readReturn({ ...books, BN: "123456789RR0001", FPE: "2024-12-31", ...over })?.government;
    expect(filed({ "4565": "Y" })).toBeNull();
    expect(filed({ "4565": "N" })).toBe(0);
    expect(filed({ "4565": "Y", "4550": "7" })).toBe(7_00);
  });
  it("stops when a column is gone, rather than reading nothing as zero", () => {
    expect(() => readReturn({ BN: "123456789RR0001", FPE: "2024-12-31" })).toThrow(/no longer has a column/);
    expect(() => readGift({ BN: "123456789RR0001" })).toThrow(/no longer has a column/);
  });
});
