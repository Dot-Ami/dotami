import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { GET as byName } from "../app/api/v0/offices/route.ts";
import { legislatures, memberIds, memberNames, memberRoles, representRoles, trusteeRoles } from "../lib/roles/read.ts";
import { mlas } from "../lib/money/queries.ts";
import { hiddenPeople, holdsHiddenName, sameMember } from "../lib/roles/hidden.ts";
import { findOffices, hideSlips, ministerOn, ministersUntil, namesOfficeHolder } from "../lib/roles/queries.ts";
import { ROLE_SOURCES } from "../lib/money/sources.ts";
import { ALSO_HIDDEN, COVERED, HIDDEN_MINISTER, NEED_BOTH_NAMES, NOBODY_THAT_DAY, NO_MINISTER, NO_ROLE, PARTLY, SIMILAR_TITLE, heldOn, lastDay, mayShow, nameWords, namesPerson, typedNames } from "../lib/roles/rules.ts";
import { ministersCover, when } from "../lib/roles/words.ts";
import { albertaDay } from "../lib/today.ts";
import { build } from "../pipeline/build.ts";
import { EXAMPLES, OFFICES, PEOPLE, writeInventedRecords } from "./helpers/invented-records.ts";

/** Who may be shown for holding public office, and nothing more than that. Everyone here is invented. */
const work = await vi.hoisted(async () => {
  const [{ mkdtempSync }, { tmpdir }, path] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = mkdtempSync(path.join(tmpdir(), "civic-roles-"));
  process.env.CIVIC_DB = path.join(dir, "a.db");
  process.env.CIVIC_TODAY = "2026-12-23";
  return dir;
});
const HIDE = path.join(work, "hidden-people.txt");
beforeAll(async () => {
  writeInventedRecords(path.join(work, "raw"));
  await build({ raw: path.join(work, "raw"), out: path.join(work, "a.db"), today: "2026-12-23", log: () => {} });
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("dates only as exact as the source", () => {
  it("a month or a year covers all of its days", () => {
    expect([lastDay("2024"), lastDay("2024-02"), lastDay("2023-02"), lastDay("2024-02-03")]).toEqual(["2024-12-31", "2024-02-29", "2023-02-28", "2024-02-03"]);
  });
  it("says maybe when the day falls inside a month or year the record leaves open", () => {
    const role = { start: "2023-06-09", end: "2024-06", endIs: "ended" as const };
    expect(["2023-06-08", "2023-06-09", "2024-05-31", "2024-06-15", "2024-07-01"].map((d) => heldOn(role, d, "2026-12-01"))).toEqual(["no", "yes", "yes", "maybe", "no"]);
    // still in office when the page was read: nothing is known about any later day
    const current = { start: "2024-06", end: null, endIs: "current" as const };
    expect(["2024-06-15", "2026-12-01", "2026-12-02"].map((d) => heldOn(current, d, "2026-12-01"))).toEqual(["maybe", "yes", "no"]);
    // a list with no start date can't answer for any day
    expect(heldOn({ start: null, end: null, endIs: "listed" }, "2026-01-01", "2026-12-01")).toBe("no");
  });
  it("an office that ended before the money records start isn't shown, and an undated list runs out", () => {
    expect(mayShow({ end: "2014-03-31", endIs: "ended" }, "2026-12-01", "2026-12-23")).toBe(false);
    expect(mayShow({ end: "2014", endIs: "ended" }, "2026-12-01", "2026-12-23")).toBe(true);
    expect(mayShow({ end: null, endIs: "listed" }, "2026-12-01", "2031-12-01")).toBe(true);
    expect(mayShow({ end: null, endIs: "listed" }, "2026-12-01", "2031-12-02")).toBe(false);
  });
});

describe("matching a typed name", () => {
  const person = { given: "Barnabas Q.", surname: "Notreal Makebelieve" };
  const names = (typed: string, who = person) => namesPerson(nameWords(typed), who);
  it("needs a surname and at least the start of a given name", () => {
    for (const typed of ["Barnabas Notreal", "notreal, barn", "B. Makebelieve", "Barnabas Q. Notreal-Makebelieve", "barnabas notreal makebelieve"]) expect(names(typed), typed).toBe("yes");
    for (const typed of ["Notreal", "Makebelieve", "Notreal Makebelieve", "Barnabas", "Zeno Notreal", "Barnabas Notrea"]) expect(names(typed), typed).toBe("no");
    expect(names("Barnabas Zeno Notreal")).toBe("partly");
  });
  it("a short form finds the long one, and the other way round", () => {
    expect(names("Wil Fictionworth", { given: "Wilhelmina", surname: "Fictionworth" })).toBe("yes");
    expect(names("Wilhelmina Fictionworth", { given: "Wil", surname: "Fictionworth" })).toBe("yes");
  });
  it("reads a title, two initials and an O the way people write them", () => {
    const fits = (typed: string, who: { given: string; surname: string }) => typedNames(typed).map((words) => namesPerson(words, who));
    expect(fits("Hon. Barnabas Notreal", person)).toContain("yes");
    expect(fits("B.Q. Notreal", person)).toContain("yes");
    expect(fits("Wilhelmina O Dreamy", { given: "Wilhelmina", surname: "O'Dreamy" })).toContain("yes");
    expect(fits("Hon.Barnabas Notreal", person)).toContain("yes");
    expect(fits("Q.Z. Fictionworth, MLA", { given: "Q.Z.", surname: "Fictionworth" })).toContain("yes");
    // a second initial the record doesn't have: shown, and said
    expect(fits("W. Q. Fictionworth", { given: "Wilhelmina", surname: "Fictionworth" })).toEqual(["partly"]);
    expect(fits("Zeno W. Fictionworth", { given: "Wilhelmina", surname: "Fictionworth" })).toEqual(["no"]);
  });
});

describe("what the list says it covers", () => {
  it("names every source it is made from, and no other", () => {
    expect(COVERED.flatMap((c) => c.sources).sort()).toEqual(ROLE_SOURCES.map((s) => s.id).sort());
  });
});

describe("looking a name up", () => {
  it("gives offices with dates and sources, and never joins two sources on a name", () => {
    const { found, message } = findOffices("Wilhelmina Fictionworth");
    expect(message).toBeNull();
    expect(found.map((f) => [f.code, f.offices.length])).toEqual([["ab-offices:9001", 2], ["ab-trustees-2025:pretend-1", 1]]);
    expect(found[0].offices.map(when)).toEqual(["Since 16 April 2019, and still listed on 23 December 2026", "9 June 2023 to June 2024"]);
    expect(when(found[1].offices[0])).toBe("Elected in October 2025. The source gives no end date");
    expect(found.flatMap((f) => f.offices).every((o) => o.source.url.startsWith("https://"))).toBe(true);
  });
  it("answers the same way for everyone who isn't in the list, whatever else we hold about them", () => {
    const none = { found: [], more: false, message: NO_ROLE };
    for (const name of [...PEOPLE, "Longago Formerly", "Nobody Atall", "Wilhelmina Notreal"]) expect(findOffices(name), name).toEqual(none);
    for (const name of ["", "Fictionworth", "?? !!", "Minister Fictionworth", "Premier Fictionworth", "Fictionworth MLA"]) expect(findOffices(name).message, name).toBe(NEED_BOTH_NAMES);
  });
  it("hides someone the moment their code is written down, however it is written, and says when a line hides nobody", () => {
    const utf16 = (text: string) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
    for (const text of ["# asked by phone\nab-offices:9001\n", "- AB-Offices:9001 (asked by phone)\r\n", utf16("ab-offices:9001\r\n")]) {
      writeFileSync(HIDE, text);
      expect(findOffices("Wilhelmina Fictionworth").found.map((f) => f.code), String(text)).toEqual(["ab-trustees-2025:pretend-1"]);
      // nobody else is offered in their place
      expect(ministerOn(EXAMPLES, "2024-01-15")).toEqual({ ministers: [], message: HIDDEN_MINISTER });
      expect(hideSlips()).toBe(0);
    }
    writeFileSync(HIDE, "ab-offices:9001x\nWilhelmina Fictionworth\n");
    expect(hideSlips()).toBe(2);
    rmSync(HIDE);
    expect(findOffices("Wilhelmina Fictionworth").found).toHaveLength(2);
  });
  it("someone hidden is gone from the list of MLAs too, matched by name because that list has no codes", () => {
    const mla = { name: "Barnabas Notreal Makebelieve", riding: "Nowhere-North" };
    expect(sameMember({ given: "Barnabas Q.", surname: "Notreal Makebelieve", place: null }, mla)).toBe(true);
    expect(sameMember({ given: "B.", surname: "Notreal Makebelieve", place: "Nowhere-North" }, mla)).toBe(true);
    expect(sameMember({ given: "Zeno", surname: "Notreal Makebelieve", place: "Nowhere-South" }, mla)).toBe(false);
    expect(sameMember({ given: "Barnabas", surname: "", place: "Nowhere-North" }, mla)).toBe(false);
    const before = mlas();
    expect(before.map((m) => m.name)).toEqual(["Wilhelmina Fictionworth", "Fictional Member"]);
    writeFileSync(HIDE, "ab-offices:9001");
    expect(mlas()).toEqual([{ riding: before[0].riding, name: "", title: null, party: null, email: null, phone: null }, before[1]]);
    rmSync(HIDE);
  });
  it("shows a match that lacks one of the names typed only when there is no better one, and says so", () => {
    const { found } = findOffices("Wilhelmina Josephine Fictionworth");
    expect(found.map((f) => f.note)).toEqual([PARTLY, PARTLY]);
    expect(findOffices("Wilhelmina Fictionworth").found.map((f) => f.note)).toEqual([null, null]);
  });
  it("knows a name in an address, so it isn't sent anywhere", () => {
    expect(["news Wilhelmina Fictionworth pdf", "fictionworth wilhelmina"].map(namesOfficeHolder)).toEqual([true, true]);
    expect(["Fictionworth", "news pretend roads", "Wilhelmina"].map(namesOfficeHolder)).toEqual([false, false, false]);
  });
  it("the API isn't kept by any cache, and says what the list leaves out", async () => {
    const response = byName(new Request("http://localhost/api/v0/offices?name=Wilhelmina+Fictionworth"));
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.notice).toContain("not a sign of anything wrong");
    // two lists are in these records. The others are named as missing, not passed over.
    expect(body.covers).toHaveLength(2);
    expect(body.leavesOut.filter((l: string) => l.includes("not all downloaded yet"))).toHaveLength(2);
    expect(body.leavesOut).toContain("lobbyists");
    // what would be left of a person if a field slipped through
    expect(JSON.stringify(body)).not.toMatch(/email|phone|postal|address|photo|gender|party/i);
  });
});

describe("who was the minister", () => {
  const on = (department: string, day: string) => ministerOn(department, day).ministers.map((m) => [m.office, m.title]);
  it("answers for a day, and says when the record leaves it open", () => {
    const held = (day: string) => ministerOn("Examples and Samples", day).ministers.map((m) => [m.name, m.held]);
    expect(held("2024-01-15")).toEqual([["Wilhelmina Fictionworth", "yes"]]);
    expect(held("2024-06-15")).toEqual([["Wilhelmina Fictionworth", "maybe"], ["Barnabas Q. Notreal Makebelieve", "maybe"]]);
    expect(ministerOn("Examples and Samples", "2023-01-01")).toEqual({ ministers: [], message: NO_MINISTER });
  });
  it("marks a post that only resembles the department's title, so it isn't taken for the answer", () => {
    const day = "2025-06-01";
    expect(ministerOn("Examples and Samples", day)).toMatchObject({ ministers: [{ office: "Minister of Examples and Samples", title: "same" }], message: null });
    expect(on("Ministry of Samples and Examples", day)).toEqual([["Minister of Examples and Samples", "same"]]);
    expect(ministerOn("Samples and Rural Testing", day)).toMatchObject({ ministers: [{ office: "Minister of Examples and Samples", title: "similar" }], message: SIMILAR_TITLE });
    // "public" and "services" are in too many titles to mean anything, unless they are all that was asked for
    expect(on("Public Service Commission", day)).toEqual([]);
    expect(on("Child and Family Services", day)).toEqual([]);
    expect(on("Public Services", day)).toEqual([["Minister of Pretend Public Services", "similar"]]);
  });
  it("never takes an associate minister for the department's own", () => {
    const db = new DatabaseSync(path.join(work, "a.db"));
    const add = db.prepare(`INSERT INTO role (person, source, given, surname, office, body, place, kind, start, start_is, "end", end_is, url, read_on) VALUES ('ab-offices:9004', 'ab-offices', 'Oswin', 'Pretender', 'Associate Minister of Testing', 'x', NULL, 'cabinet', '2023-01-01', 'started', NULL, 'current', 'https://www.assembly.ab.ca/', '2026-12-23')`);
    add.run();
    db.close();
    expect(ministerOn("Testing", "2024-01-15")).toMatchObject({ ministers: [{ office: "Associate Minister of Testing", title: "similar" }], message: SIMILAR_TITLE });
    const again = new DatabaseSync(path.join(work, "a.db"));
    again.exec("DELETE FROM role WHERE person = 'ab-offices:9004'");
    again.close();
  });
  it("says when the list has nobody in the post that day, instead of blaming a new name", () => {
    const db = new DatabaseSync(path.join(work, "a.db"));
    const add = db.prepare(`INSERT INTO role (person, source, given, surname, office, body, place, kind, start, start_is, "end", end_is, url, read_on) VALUES (?, 'ab-offices', 'Oswin', 'Pretender', ?, 'x', NULL, 'cabinet', ?, 'started', ?, 'ended', 'https://www.assembly.ab.ca/', '2026-12-23')`);
    for (const [who, title, from, to] of [["1", "Minister of Potions", "2020-01-01", "2022-05-31"], ["2", "Minister of Potions", "2022-06-21", "2023-01-31"], ["1", "Minister of Potions", "2024-01-01", "2024-02-01"], ["1", "Minister Responsible for the Status of Potions", "2020-01-01", "2020-02-01"]]) add.run(`ab-offices:91${who}`, title, from, to);
    expect(ministerOn("Potions", "2022-06-10")).toEqual({ ministers: [], message: NOBODY_THAT_DAY });
    expect(ministerOn("Potions", "2023-06-10").message).toBe(NO_MINISTER); // eleven months: the work had probably moved
    expect(ministerOn("Status of Potions", "2020-01-15")).toMatchObject({ ministers: [{ title: "same" }], message: null });
    db.exec("DELETE FROM role WHERE person LIKE 'ab-offices:91%'");
    db.close();
  });
  it("says so when someone who fits is hidden, and never offers the next best in their place", () => {
    const [a, b] = [ministerOn("Pretend Examples", "2025-06-01"), ministerOn("Pretend Public Services", "2025-06-01")];
    expect([a.ministers.length, a.message, b.message]).toEqual([2, SIMILAR_TITLE, null]);
    const handover = "2024-06-15"; // two people held the post that month
    writeFileSync(HIDE, "ab-offices:9001");
    expect(ministerOn("Examples and Samples", handover)).toMatchObject({ ministers: [{ name: "Barnabas Q. Notreal Makebelieve", title: "same" }], message: ALSO_HIDDEN });
    writeFileSync(HIDE, "ab-offices:9002");
    expect(ministerOn("Pretend Examples", "2025-06-01")).toEqual({ ministers: [], message: HIDDEN_MINISTER });
    rmSync(HIDE);
  });
  it("says which days it can answer for", () => {
    expect(ministersUntil()).toBe("2026-12-23");
    for (const day of ["2013-01-01", "2027-01-01"]) expect(ministerOn(EXAMPLES, day)).toEqual({ ministers: [], message: ministersCover("2026-12-23") });
  });
  it("never offers someone whose title shares no word with the department", () => {
    for (const [department, day] of [["Agriculture", "2024-01-15"], ["Ministry of", "2024-01-15"], ["Examples", "yesterday"]]) expect(ministerOn(department, day), department).toEqual({ ministers: [], message: NO_MINISTER });
  });
});

it("a day is Alberta's, not the server's: late evening there is already tomorrow in UTC", () => {
  expect(["2026-12-24T05:30:00Z", "2026-12-24T07:30:00Z", "2026-07-01T05:59:00Z", "2026-07-01T06:01:00Z"].map((t) => albertaDay(new Date(t)))).toEqual(["2026-12-23", "2026-12-24", "2026-06-30", "2026-07-01"]);
});

describe("what gets into the database", () => {
  it("only the listed fields, and nobody who left before the money records start", () => {
    const db = new DatabaseSync(path.join(work, "a.db"), { readOnly: true });
    const columns = (db.prepare("SELECT name FROM pragma_table_info('role')").all() as { name: string }[]).map((c) => c.name);
    expect(columns).toEqual(["id", "person", "source", "given", "surname", "office", "body", "place", "kind", "start", "start_is", "end", "end_is", "url", "read_on"]);
    expect((db.prepare("SELECT COUNT(*) n FROM role").get() as { n: number }).n).toBe(OFFICES.length - 1);
    expect(db.prepare("SELECT 1 FROM role WHERE surname = 'Formerly'").get()).toBeUndefined();
    db.close();
  });
  it("someone hidden isn't stored by the next build either, only that a post was held", async () => {
    writeFileSync(HIDE, "ab-offices:9001\nab-offices:gone\n");
    const out = path.join(work, "b.db");
    const log: string[] = [];
    await build({ raw: path.join(work, "raw"), out, today: "2026-12-23", log: (line) => log.push(line) });
    rmSync(HIDE);
    expect(log.join("\n")).toMatch(/these codes match nobody now.*ab-offices:gone/);
    const db = new DatabaseSync(out, { readOnly: true });
    expect(db.prepare("SELECT DISTINCT given, surname, place, url FROM role WHERE person = 'ab-offices:9001'").all()).toEqual([{ given: "", surname: "", place: null, url: "" }]);
    expect(db.prepare("SELECT name, email, phone FROM mla ORDER BY riding").all()).toEqual([{ name: "", email: null, phone: null }, expect.objectContaining({ name: "Fictional Member" })]);
    // the build keeps a check of the name, so an address that holds it still isn't sent anywhere
    const { value } = db.prepare("SELECT value FROM meta WHERE key = 'hidden-names'").get() as { value: string };
    db.close();
    const checks = new Set(JSON.parse(value) as string[]);
    expect(value).not.toMatch(/wilhelmina|fictionworth/i);
    expect(["news wilhelmina fictionworth pdf", "fictionworth wilhelmina"].map((t) => holdsHiddenName(nameWords(t), checks))).toEqual([true, true]);
    expect(["wilhelmina", "news fictionworth", "barnabas notreal"].map((t) => holdsHiddenName(nameWords(t), checks))).toEqual([false, false, false]);
    // the trustee with the same name is another record, so that one stays
    expect(readFileSync(out).includes("nowhere.east@example.invalid")).toBe(false);
  });
});

const row = (table: string, cells: [string, string][]) => `<div class="${table} mla_table">\r\n${cells.map(([label, value], i) => `<div class="col${i + 1}"><span class="label">${label}</span><span class="data">${value}</span></div>`).join("\r\n")}\r\n</div>`;
const service = (start: string, end: string) => row("mla_dos", [["Start", start], ["End", end], ["Total", "10 Days <div>0 Years</div>"], ["Note", "By-election after a death"]]);
const election = (date: string, riding: string, result: string) => row("mla_cec", [["Date", date], ["Type", "General"], ["Party", "Example Party"], ["Constituency", riding], ["Result", result], ["Legislature", "30"]]);
const held = (start: string, end: string, type: string, position: string) => row("mla_or", [["Start", start], ["End", end], ["Type", type], ["Position", position]]);
const page = (dos: string, cec: string, or: string) => `<p>Born in Nowhere. Married with two children. 1 Pretend Street</p><div id="mla_dos">${dos}</div><div id="mla_cec">${cec}</div><div id="mla_or">${or}</div>`;
const NAME = { given: "Wilhelmina", surname: "Fictionworth" };

describe("reading the official pages", () => {
  it("takes the seat and the offices, with ridings only from elections won", () => {
    const html = page(service("2019-Apr-16", "Current"), election("2019-Apr-16", "Nowhere-East", "Elected") + election("2015-May-05", "Nowhere-West", "Defeated"), held("2023-Jun-09", "2024-Jun", "Executive Council", "Minister of Examples &amp; Samples") + held("2009", "2011", "Opposition", "Critic for Pretending"));
    const roles = memberRoles(html, "9001", NAME);
    expect(roles.map((r) => [r.office, r.kind, r.place, r.start, r.end, r.endIs])).toEqual([
      ["Member of the Legislative Assembly (MLA)", "assembly", "Nowhere-East", "2019-04-16", null, "current"],
      ["Minister of Examples & Samples", "cabinet", null, "2023-06-09", "2024-06", "ended"],
    ]);
    expect(JSON.stringify(roles)).not.toMatch(/married|children|street|death|defeated|party/i);
  });
  it("one table's row can't take the next table's dates", () => {
    const broken = page(service("2019-Apr-16", "Current"), "", "").replace(/<div class="col4">.*?<\/div>/, "") + held("2023-Jun-09", "Current", "Executive Council", "Minister");
    expect(() => memberRoles(broken, "9001", NAME)).toThrow(/doesn't look the way it did/);
    expect(() => memberRoles(page(service("Spring 2019", "Current"), "", ""), "9001", NAME)).toThrow(/date can't be read/);
    expect(() => memberRoles("<p>Down for maintenance</p>", "9001", NAME)).toThrow(/no mla_dos table/);
    expect(() => memberNames("<table><th>Name</th></table>")).toThrow(/has changed/);
    // a row marked up another way is a row that would be missed, and a renamed heading would hide a minister
    const whole = page(service("2019-Apr-16", "Current"), "", held("2023-Jun-09", "Current", "Executive Council", "Minister of Examples"));
    expect(memberRoles(whole.replace("<div class=\"mla_dos mla_table\">", "<div class=\"mla_dos th mla_table\"></div>$&"), "9001", NAME)).toHaveLength(2);
    expect(() => memberRoles(whole.replace("mla_or mla_table", "mla_or current mla_table"), "9001", NAME)).toThrow(/look the way they did/);
    expect(() => memberRoles(whole.replace("Executive Council", "Cabinet Council"), "9001", NAME)).toThrow(/heading this reader doesn't know/);
  });
  it("a list page that names nobody, or a legislature that is missing, stops the download instead of dropping people", () => {
    const link = (id: string) => `<a href="/members/member-information?mid=${id}&legl=31">Fictionworth</a>`;
    expect(memberIds(link("9001") + link("9002") + link("9001"))).toEqual(["9001", "9002"]);
    expect(() => memberIds("<h1>Down for maintenance</h1>")).toThrow(/names nobody/);
    const list = (...n: number[]) => n.map((l) => `<a href="?legl=${l}#m">`).join("");
    expect(legislatures(list(31, 30, 29, 28, 27, 28))).toEqual([28, 29, 30, 31]);
    for (const html of ["", list(31, 30, 29), list(28, 29, 31, 32), list(28)]) expect(() => legislatures(html), html).toThrow(/has changed/);
  });
  it("keeps only trustees marked as elected", () => {
    const rows = [["Pretend list"], ["Auth Code", "Authority Name", "Ward/Subdivision", "First Name", "Last Name", "Incumbent", "Acclaimed", "Elected", "# of Votes"], ["1", "Pretend School Division", "Ward 1", "Wilhelmina", "Fictionworth", "", "", "Y", "10"], ["1", "Pretend School Division", "Ward 1", "Tobias", "Wimplethorpe", "", "", "N", "9"]];
    const roles = trusteeRoles(rows, { source: "ab-trustees-2025", elected: "2025-10", page: "https://open.alberta.ca/" });
    expect(roles.map((r) => [r.given, r.surname, r.start, r.startIs, r.endIs])).toEqual([["Wilhelmina", "Fictionworth", "2025-10", "elected", "listed"]]);
    expect(() => trusteeRoles([["First Name", "Last Name"]], { source: "x", elected: "2025-10", page: "" })).toThrow(/columns have changed/);
  });
  it("keeps a councillor's office and page, and none of the contact details beside them", () => {
    const listed = { first_name: "Wilhelmina", last_name: "Fictionworth", elected_office: "Councillor", district_name: "Ward 1", representative_set_name: "Pretend City Council", url: "http://her-own-site.example", source_url: "https://pretend.example/council", email: "w@example.invalid", photo_url: "https://pretend.example/w.jpg", gender: "F", offices: [{ tel: "555-0100", postal: "1 Pretend Street" }], personal_url: "https://home.example" };
    const roles = representRoles(JSON.stringify({ objects: [listed], meta: { next: null } }), "represent-pretend", "https://represent.opennorth.ca/pretend/");
    expect(roles.map((r) => [r.office, r.body, r.place, r.start, r.url])).toEqual([["Councillor", "Pretend City Council", "Ward 1", null, "https://pretend.example/council"]]);
    expect(JSON.stringify(roles)).not.toMatch(/example\.invalid|555|Street|jpg|home|her-own/);
    expect(() => representRoles(JSON.stringify({ objects: [listed], meta: { next: "/more" } }), "x", "")).toThrow(/whole list/);
    // no secure page of its own: the list's page stands in, and a person with no name stops the build
    const [plain] = representRoles(JSON.stringify({ objects: [{ ...listed, source_url: "http://pretend.example" }], meta: { next: null } }), "x", "https://represent.opennorth.ca/pretend/");
    expect(plain.url).toBe("https://represent.opennorth.ca/pretend/");
    expect(() => representRoles(JSON.stringify({ objects: [{ ...listed, last_name: "" }], meta: { next: null } }), "x", "")).toThrow(/without a first or a last name/);
  });
});
