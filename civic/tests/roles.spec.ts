import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { GET as byName } from "../app/api/v0/offices/route.ts";
import { memberNames, memberRoles, representRoles, trusteeRoles } from "../lib/roles/read.ts";
import { findOffices, ministerOn } from "../lib/roles/queries.ts";
import { ROLE_SOURCES } from "../lib/money/sources.ts";
import { COVERED, NEED_BOTH_NAMES, NO_ROLE, heldOn, lastDay, mayShow, nameWords, namesPerson } from "../lib/roles/rules.ts";
import { when } from "../lib/roles/words.ts";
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
    for (const typed of ["Barnabas Notreal", "notreal, barn", "B. Makebelieve", "Barnabas Q. Notreal-Makebelieve", "barnabas notreal makebelieve"]) expect(names(typed), typed).toBe(true);
    for (const typed of ["Notreal", "Makebelieve", "Notreal Makebelieve", "Barnabas", "Zeno Notreal", "Barnabas Zeno Notreal", "Barnabas Notrea"]) expect(names(typed), typed).toBe(false);
  });
  it("a short form finds the long one, and the other way round", () => {
    expect(names("Wil Fictionworth", { given: "Wilhelmina", surname: "Fictionworth" })).toBe(true);
    expect(names("Wilhelmina Fictionworth", { given: "Wil", surname: "Fictionworth" })).toBe(true);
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
    for (const name of ["", "Fictionworth", "?? !!"]) expect(findOffices(name).message, name).toBe(NEED_BOTH_NAMES);
  });
  it("hides someone the moment their code is written down", () => {
    writeFileSync(HIDE, "# asked by phone\nab-offices:9001\n");
    expect(findOffices("Wilhelmina Fictionworth").found.map((f) => f.code)).toEqual(["ab-trustees-2025:pretend-1"]);
    expect(ministerOn(EXAMPLES, "2024-01-15")).toEqual([]);
    rmSync(HIDE);
    expect(findOffices("Wilhelmina Fictionworth").found).toHaveLength(2);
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
  it("answers for a day, and says when the record leaves it open", () => {
    const on = (day: string) => ministerOn("Examples and Samples", day).map((m) => [m.name, m.held]);
    expect(on("2024-01-15")).toEqual([["Wilhelmina Fictionworth", "yes"]]);
    expect(on("2024-06-15")).toEqual([["Wilhelmina Fictionworth", "maybe"], ["Barnabas Q. Notreal Makebelieve", "maybe"]]);
    expect(on("2023-01-01")).toEqual([]);
  });
  it("marks a post that only resembles the department's title, so it isn't taken for the answer", () => {
    const on = (department: string, day = "2025-06-01") => ministerOn(department, day).map((m) => [m.office, m.title]);
    expect(on("Examples and Samples")).toEqual([["Minister of Examples and Samples", "same"]]);
    expect(on("Ministry of Samples and Examples")).toEqual([["Minister of Examples and Samples", "same"]]);
    expect(on("Samples and Rural Testing")).toEqual([["Minister of Examples and Samples", "similar"]]);
    // "public" and "services" are in too many titles to mean anything
    expect(on("Public Service Commission")).toEqual([]);
    expect(on("Child and Family Services")).toEqual([]);
  });
  it("never offers someone whose title shares no word with the department", () => {
    expect(ministerOn("Agriculture", "2024-01-15")).toEqual([]);
    expect(ministerOn("Ministry of", "2024-01-15")).toEqual([]);
    expect(ministerOn("Examples", "yesterday")).toEqual([]);
  });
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
  it("someone hidden isn't stored by the next build either", async () => {
    writeFileSync(HIDE, "ab-offices:9002\n");
    const out = path.join(work, "b.db");
    await build({ raw: path.join(work, "raw"), out, today: "2026-12-23", log: () => {} });
    rmSync(HIDE);
    expect(readFileSync(out).includes("Notreal Makebelieve")).toBe(false);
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
  });
  it("keeps only trustees marked as elected", () => {
    const rows = [["Pretend list"], ["Auth Code", "Authority Name", "Ward/Subdivision", "First Name", "Last Name", "Incumbent", "Acclaimed", "Elected", "# of Votes"], ["1", "Pretend School Division", "Ward 1", "Wilhelmina", "Fictionworth", "", "", "Y", "10"], ["1", "Pretend School Division", "Ward 1", "Tobias", "Wimplethorpe", "", "", "N", "9"]];
    const roles = trusteeRoles(rows, { source: "ab-trustees-2025", elected: "2025-10", page: "https://open.alberta.ca/" });
    expect(roles.map((r) => [r.given, r.surname, r.start, r.startIs, r.endIs])).toEqual([["Wilhelmina", "Fictionworth", "2025-10", "elected", "listed"]]);
    expect(() => trusteeRoles([["First Name", "Last Name"]], { source: "x", elected: "2025-10", page: "" })).toThrow(/columns have changed/);
  });
  it("keeps a councillor's office and page, and none of the contact details beside them", () => {
    const listed = { first_name: "Wilhelmina", last_name: "Fictionworth", elected_office: "Councillor", district_name: "Ward 1", representative_set_name: "Pretend City Council", url: "http://her-own-site.example", source_url: "https://pretend.example/council", email: "w@example.invalid", photo_url: "https://pretend.example/w.jpg", gender: "F", offices: [{ tel: "555-0100", postal: "1 Pretend Street" }], personal_url: "https://home.example" };
    const roles = representRoles(JSON.stringify({ objects: [listed], meta: { next: null } }), "represent-pretend");
    expect(roles.map((r) => [r.office, r.body, r.place, r.start, r.url])).toEqual([["Councillor", "Pretend City Council", "Ward 1", null, "https://pretend.example/council"]]);
    expect(JSON.stringify(roles)).not.toMatch(/example\.invalid|555|Street|jpg|home|her-own/);
    expect(() => representRoles(JSON.stringify({ objects: [listed], meta: { next: "/more" } }), "x")).toThrow(/whole list/);
  });
});
