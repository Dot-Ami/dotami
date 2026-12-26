import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as money from "../lib/money/queries.ts";
import { KindModel } from "../lib/money/recipient-kind.ts";
import { lookedUpAs, mayShowParty, namesSomeone, outsideServer } from "../mcp/outside.ts";
import { SITES, politeAsk, type Tools } from "../mcp/polite.ts";
import { recordsServer } from "../mcp/records.ts";
import { build } from "../pipeline/build.ts";
import { PEOPLE, PERSON_FIRM, UNPLACED, writeInventedRecords } from "./helpers/invented-records.ts";

/** The two MCP servers, on invented records and invented answers from outside. No test goes online. */
const work = await vi.hoisted(async () => {
  const [{ mkdtempSync }, { tmpdir }, path] = await Promise.all([import("node:fs"), import("node:os"), import("node:path")]);
  const dir = mkdtempSync(path.join(tmpdir(), "civic-mcp-"));
  process.env.CIVIC_DB = path.join(dir, "a.db");
  process.env.CIVIC_TODAY = "2026-12-23";
  return dir;
});
beforeAll(async () => {
  writeInventedRecords(path.join(work, "raw"));
  await build({ raw: path.join(work, "raw"), out: path.join(work, "a.db"), today: "2026-12-23", log: () => {} });
  // The invented files are too short to learn names from, so what a real build works out is put in by hand.
  const people = "ZEPHYRINE TOBIAS MARGOLOTTA OSWIN PERPETUA".split(" ").flatMap((f) => "QUILLFEATHER WIMPLETHORPE PENNYWHISK BRACKLETHWAITE".split(" ").map((l) => ({ name: `${f} ${l}`, organisation: false })));
  const firms = "FABRICATED PRETEND RENAMED OFFSHOOT HOLDINGS".split(" ").flatMap((t) => "SOFTWARE HARDWARE PAVING EXAMPLE CORP".split(" ").map((k) => ({ name: `${t} ${k}`, organisation: true })));
  const db = new DatabaseSync(path.join(work, "a.db"));
  db.prepare("INSERT INTO meta VALUES ('kind-model', ?)").run(KindModel.train(Array.from({ length: 40 }, () => [...people, ...firms]).flat()).toText());
  db.prepare("UPDATE org SET maybe_person = 1 WHERE name = 'Pretend Pumps Ltd.'").run();
  db.close();
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

type Result = { isError?: boolean; content: { type: string; text?: string }[]; structuredContent?: Record<string, unknown> };
/** One client over the current protocol, in this process. */
async function connect(make: () => McpServer) {
  const handler = createMcpHandler(make);
  const client = new Client({ name: "test", version: "0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://test.invalid/mcp"), { fetch: (url, init) => handler.fetch(new Request(url, init)) }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as unknown as Result;
    const text = result.content.map((c) => c.text ?? "").join("");
    return { error: result.isError === true, text, data: (result.structuredContent ?? {}) as Record<string, never> };
  };
  return { client, call, close: async () => (await client.close(), await handler.close()) };
}

describe("the records server", () => {
  it("only reads, says so, and takes nothing it doesn't know", async () => {
    const { client, call, close } = await connect(recordsServer);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["search_organisations", "get_organisation", "compare_organisations", "search_charities", "get_charity", "check_official_lists", "where_to_look", "get_supplier_payments", "list_questions", "get_question", "find_public_office", "who_was_minister", "list_sources"]);
    for (const t of tools) {
      expect(t.annotations, t.name).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
    }
    expect(client.getInstructions()).toContain("where a person lives");
    expect((await call("search_organisations", { name: "software", folder: "/etc" })).error).toBe(true);
    await expect(client.callTool({ name: "delete_everything", arguments: {} })).rejects.toThrow();
    await close();
  });

  it("follows an organisation from its name to its money and its questions", async () => {
    const { call, close } = await connect(recordsServer);
    const [found] = (await call("search_organisations", { name: "fabricated software" })).data.data as { slug: string; name: string }[];
    const org = (await call("get_organisation", { slug: found.slug })).data.data as { sole_cents: number; contracts: unknown[]; leads: { id: string }[] };
    expect([org.sole_cents, org.contracts.length]).toEqual([500_000_00, 1]);
    expect(org).toMatchObject({ corporations: [{ number: "0000001", byName: true }, { number: "0000009" }], aboutCorporations: { careful: expect.stringContaining("isn’t proof") } });
    const question = (await call("get_question", { id: org.leads[0].id })).data.data as { ordinaryReasons: string[]; nextSteps: { ifStuck: string[] }[]; contracts: unknown[] };
    expect(question.ordinaryReasons.length).toBeGreaterThan(1);
    expect(question.nextSteps.every((s) => s.ifStuck.length > 0)).toBe(true);
    expect(question.contracts).toHaveLength(1);
    expect((await call("get_organisation", { slug: "no-such-thing" })).data.data).toMatch(/Nothing on record/);
    await close();
  });

  it("finds a charity by name or number, and only a charity", async () => {
    const { call, close } = await connect(recordsServer);
    const found = (await call("search_charities", { name: "invented learning" })).data.data as { charities: { bn: string }[] };
    expect(found.charities).toHaveLength(1);
    const one = (await call("get_charity", { number: found.charities[0].bn })).data.data as Record<string, unknown>;
    expect(one).toMatchObject({ name: "Invented Learning Society", site: "invented-learning.example", about: expect.stringContaining("Canada Revenue Agency"), corporations: [{ number: "0000005", byName: false }], aboutCorporations: { careful: expect.not.stringContaining("proof") } });
    expect(one.organisation).toEqual({ name: "Invented Learning Society", slug: "invented-learning-society", grants_cents: expect.any(Number) }); // and not our own mark on it
    expect((await call("get_charity", { number: "999999999RR0001" })).text).toContain("Nothing on record");
    await close();
  });

  it("checks a name against Canada's lists without saying it is the same body, and never holds the people on them", async () => {
    const { call, close } = await connect(recordsServer);
    const check = async (name: string) => (await call("check_official_lists", { name })).data.data as { read: unknown; sameName: unknown[]; sameButForTheEnding: unknown[]; notChecked: string[]; caution: string };
    expect(await check("FABRICATED SOFTWARE LIMITED")).toMatchObject({ read: { lists: 1, organisations: 3 }, sameButForTheEnding: [{ name: "Fabricated Software" }], sameName: [{ list: "Sanctions: Russia", name: "Fabricated Software Ltd.", listedAs: null }], caution: expect.stringContaining("isn't shown to be the same body") });
    expect((await check("Imaginary Arms and Co")).sameName).toMatchObject([{ listedAs: "Pretend Weapons Works" }]);
    for (const name of ["Zephyrine Quillfeather", "Quillfeather", "Weapons Works"]) expect(await check(name), name).toMatchObject({ sameName: [], sameButForTheEnding: [] });
    // two endings are two companies, and a name without one could be either
    expect(await check("Fabricated Software Inc.")).toMatchObject({ sameName: [], sameButForTheEnding: [{ name: "Fabricated Software" }] });
    expect(await check("Fabricated Software")).toMatchObject({ sameName: [{ name: "Fabricated Software" }], sameButForTheEnding: [{ name: "Fabricated Software Ltd." }] });
    // a list that isn't on this computer wasn't checked, and that is said
    expect((await check("Fabricated Software")).notChecked).toContain("Listed terrorist entities");
    // letters we can't read are said to be unread, never "not on the lists"
    expect((await call("check_official_lists", { name: "«...»" })).text).toMatch(/wasn't checked/);
    expect((await call("check_official_lists", { name: "Неизвестно" })).data.data).toMatchObject({ sameName: [], notes: expect.arrayContaining([expect.stringContaining("another alphabet")]) });
    await close();
  });

  it("says where to look next, and leaves a name out when it may be a person's", async () => {
    const { call, close } = await connect(recordsServer);
    const text = async (name: string) => (await call("where_to_look", { slug: money.searchOrganisations(name)[0].slug })).text;
    expect(await text("fabricated software")).toContain("offshoreleaks.icij.org/search?q=Fabricated%20Software");
    expect(await text("fabricated software")).toMatch(/onTheFederalRegister[^]*corpId=0000001[^]*isn’t proof/);
    const hidden = (await call("where_to_look", { slug: money.searchOrganisations("Pretend Pumps")[0].slug })).data.data as { places: { places: { url: string; filled: boolean }[] }[] };
    expect(hidden.places.flatMap((g) => g.places).filter((p) => p.filled || /pretend/i.test(p.url))).toEqual([]);
    expect((await call("where_to_look", { slug: money.searchOrganisations("fabricated software")[0].slug, charity: "000000001RR0001" })).text).toMatch(/either slug or charity/);
    await close();
  });

  it("adds a department's payments up the way the page does", async () => {
    const { call, close } = await connect(recordsServer);
    const paid = (await call("get_supplier_payments", { year: 2025 })).data.data as { cents: { all: number }; departments: { buyer: string }[] };
    expect(paid.cents.all).toBe(money.paidParts(2025).all);
    expect((await call("get_supplier_payments", { year: 2025, department: "Not a department" })).data.data).toMatchObject({ departments: paid.departments.map((d) => d.buyer) });
    await close();
  });

  it("no tool gives a private person's name, or says which firm carries one", async () => {
    const { call, close } = await connect(recordsServer);
    const answers = await Promise.all([
      ...[...PEOPLE, UNPLACED].flatMap((name) => [call("search_organisations", { name }), call("find_public_office", { firstName: name.split(" ")[0], lastName: name.split(" ")[1] })]),
      call("get_supplier_payments", { year: 2025 }),
      call("list_questions"),
      ...money.leads().map((l) => call("get_question", { id: l.id })),
      call("list_sources"),
    ]);
    const all = answers.map((a) => a.text).join("\n");
    for (const name of [...PEOPLE, UNPLACED].flatMap((n) => n.split(" "))) expect(all.toUpperCase(), name).not.toContain(name);
    expect(all).not.toMatch(/person_named|maybe_person/);
    const slug = money.searchOrganisations(PERSON_FIRM.split(" ")[1])[0].slug;
    expect((await call("get_organisation", { slug })).text).not.toMatch(/person_named|maybe_person/);
    await close();
  });

  it("offices come with what the list leaves out, and never beside a pattern", async () => {
    const { call, close } = await connect(recordsServer);
    const none = await call("find_public_office", { firstName: "Nobody", lastName: "Atall" });
    expect(none.data.data).toMatchObject({ found: [], message: "No public office in our records." });
    expect((none.data.data as { leavesOut: string[] }).leavesOut).toContain("lobbyists");
    // an answer that names a person never comes with the sentence about patterns
    for (const a of [none, await call("find_public_office", { firstName: "Wilhelmina", lastName: "Fictionworth" }), await call("who_was_minister", { department: "Examples and Samples", day: "2024-01-15" })]) expect(String(a.data.notice)).not.toMatch(/pattern|question/i);
    const [minister] = ((await call("who_was_minister", { department: "Examples and Samples", day: "2024-01-15" })).data.data as { ministers: { name: string }[] }).ministers;
    expect(minister.name).toBe("Wilhelmina Fictionworth");
    const questions = [await call("list_questions"), ...(await Promise.all(money.leads().map((l) => call("get_question", { id: l.id }))))];
    expect(questions.map((q) => q.text).join()).not.toContain("Fictionworth");
    expect((await call("who_was_minister", { department: "Samples and Testing", day: "2024-01-15" })).data.data).toMatchObject({ ministers: [{ title: "similar" }], message: expect.stringContaining("check before you name anyone") });
    expect((await call("who_was_minister", { department: "Agriculture", day: "2024-01-15" })).data.data).toMatchObject({ ministers: [], message: expect.stringContaining("Departments change names") });
    expect((await call("who_was_minister", { department: "Examples", day: "last spring" })).error).toBe(true);
    await close();
  });

  it("answers a client that only speaks the older protocol", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const server = recordsServer();
    const client = new Client({ name: "test", version: "0" });
    await server.connect(a);
    await client.connect(b);
    expect((await client.listTools()).tools).toHaveLength(13);
    expect((await client.getPrompt({ name: "follow_the_money", arguments: { about: "Town of Nowhere" } })).messages[0].content).toMatchObject({ type: "text" });
    await client.close();
    await server.close();
  });
});

describe("started as a program", () => {
  const start = async (which: string, env: Record<string, string>) => {
    // from another folder, the way Claude Desktop starts it
    const transport = new StdioClientTransport({ command: process.execPath, args: ["--no-warnings", path.join(import.meta.dirname, "..", "mcp", "main.ts"), which], cwd: "/", env: { ...getDefaultEnvironment(), ...env }, stderr: "pipe" });
    let errors = "";
    transport.stderr?.on("data", (d: Buffer) => (errors += d.toString()));
    const client = new Client({ name: "test", version: "0" });
    await client.connect(transport);
    return { client, errors: () => errors };
  };
  it("both servers start, answer, and print nothing a person typed", async () => {
    const [records, outside] = await Promise.all([start("records", { CIVIC_DB: path.join(work, "a.db") }), start("outside", { CIVIC_DB: path.join(work, "a.db") })]);
    const answer = (await records.client.callTool({ name: "find_public_office", arguments: { firstName: "Wilhelmina", lastName: "Fictionworth" } })) as unknown as Result;
    expect(answer.content[0].text).toContain("Minister of Examples and Samples");
    expect((await outside.client.listTools()).tools.map((t) => t.name)).toEqual(["find_federal_contracts", "find_federal_grants", "find_company", "get_company_family", "find_offshore_company", "find_court_decisions", "find_alberta_news", "find_old_copies"]);
    expect(records.errors() + outside.errors()).toBe("");
    await Promise.all([records.client.close(), outside.client.close()]);
  }, 20_000);
  it("says how to get the records when they aren't there", async () => {
    const { client } = await start("records", { CIVIC_DB: path.join(work, "nowhere.db") });
    const answer = (await client.callTool({ name: "search_organisations", arguments: { name: "anything" } })) as unknown as Result;
    expect([answer.isError, answer.content[0].text]).toEqual([true, expect.stringContaining("npm run data")]);
    await client.close();
  }, 20_000);
});

// --- outside ----------------------------------------------------------------------------------------

const LEI = "INVENTEDLEI000000001".slice(0, 18) + "01";
const PARENT = "INVENTEDLEI000000002".slice(0, 18) + "02";
const OTHER = "INVENTEDLEI000000003".slice(0, 18) + "03";
const federal = (rows: Record<string, string | null>[]) => ({ success: true, result: { total: rows.length, records: rows.map((r, i) => ({ _id: i + 1, ...r })) } });
const company = (lei: string, name: string, over: Record<string, unknown> = {}, parents: Record<string, unknown> = {}) => ({
  type: "lei-records", id: lei,
  attributes: { lei, entity: { legalName: { name, language: "en" }, headquartersAddress: { addressLines: ["1 Pretend Street"], city: "Nowhere", region: "CA-AB", country: "CA", postalCode: "T0T 0T0" }, jurisdiction: "CA-AB", category: "GENERAL", status: "ACTIVE", registeredAs: "2010000001", creationDate: "2001-02-03T00:00:00Z", ...over }, registration: { status: "ISSUED", lastUpdateDate: "2026-01-02T00:00:00Z" } },
  relationships: parents,
});

/** A clock and a web of our own. `web` answers by address; everything asked is written down. */
function world(web: (url: URL) => Response) {
  const asked: { url: URL; at: number; init: RequestInit }[] = [];
  let now = Date.parse("2026-12-23T12:00:00Z");
  const times = path.join(work, "outside-times.json");
  const tools: Tools = { times, now: () => now, sleep: (ms) => new Promise((done) => setImmediate(() => done(void (now += ms)))), fetch: async (url, init) => (asked.push({ url, at: now, init }), web(url)) };
  return { tools, asked, ask: politeAsk(tools), pass: (ms: number) => (now += ms), times };
}
const json = (value: unknown, init?: ResponseInit) => new Response(JSON.stringify(value), init);
beforeEach(() => rmSync(path.join(work, "outside-times.json"), { force: true }));

describe("the way out", () => {
  const get = (address: string) => new URL(address);
  it("asks only the sites on the list, over https, and never with a sort", async () => {
    const { ask, asked } = world(() => json({}));
    for (const address of ["https://example.com/", "http://open.canada.ca/", "https://open.canada.ca:8443/", "https://user@open.canada.ca/", "https://open.canada.ca.example.com/", "https://127.0.0.1/", "https://constructor/"]) await expect(ask(get(address)), address).rejects.toThrow(/isn't on this tool's list/);
    await expect(ask(get("https://open.canada.ca/data?q=a&sort=b"))).rejects.toThrow(/doesn't allow sorted/);
    expect(asked).toEqual([]);
  });
  it("waits the time each site asks for, even when several are asked for at once or the server is started again", async () => {
    const first = world(() => json({}));
    await Promise.all([1, 2].map((n) => first.ask(get(`https://open.canada.ca/${n}`))));
    expect(first.asked[1].at - first.asked[0].at).toBeGreaterThanOrEqual(20_000);
    const again = politeAsk(first.tools);
    await again(get("https://open.canada.ca/3"));
    expect(first.asked[2].at - first.asked[1].at).toBeGreaterThanOrEqual(20_000);
  });
  it("two copies running at once keep one pause between them", async () => {
    const { tools, asked } = world(() => json({}));
    const [a, b] = [politeAsk(tools), politeAsk(tools)];
    await Promise.all([a(get("https://open.canada.ca/1")), b(get("https://open.canada.ca/2"))]);
    expect(asked).toHaveLength(2);
    expect(asked[1].at - asked[0].at).toBeGreaterThanOrEqual(20_000);
  });
  it("two copies never have a request open at one site together, however slow it is", async () => {
    const { tools, asked } = world(() => json({}));
    let [open, most] = [0, 0];
    const slow: Tools = { ...tools, fetch: async (url, init) => {
      most = Math.max(most, ++open);
      const answer = await tools.fetch(url, init);
      await tools.sleep(7_000);
      open -= 1;
      return answer;
    } };
    const copies = [politeAsk(slow), politeAsk(slow), politeAsk(slow)];
    await Promise.all(copies.map((ask, i) => ask(get(`https://api.gleif.org/${i}`))));
    expect([asked.length, most]).toEqual([3, 1]);
  });
  it("a time saved by a computer whose clock was wrong doesn't lock a site out for good", async () => {
    const { ask, times, pass, asked } = world(() => json({}));
    writeFileSync(times, JSON.stringify({ "api.gleif.org": Date.parse("2031-01-01T00:00:00Z") }));
    await expect(ask(get("https://api.gleif.org/a"))).rejects.toThrow(/about 10 minutes/);
    pass(10 * 60_000);
    await ask(get("https://api.gleif.org/a"));
    expect(asked).toHaveLength(1);
  });
  it("asks once for the same thing, and says the day it was read", async () => {
    const { ask, asked, pass } = world(() => json({ a: 1 }));
    expect(await ask(get("https://api.gleif.org/a"))).toEqual({ data: { a: 1 }, readAt: "2026-12-23" });
    pass(60_000);
    await ask(get("https://api.gleif.org/a"));
    expect(asked).toHaveLength(1);
  });
  it("stops when a site says to slow down, and doesn't follow it anywhere else", async () => {
    const busy = world(() => new Response("", { status: 429 }));
    await expect(busy.ask(get("https://api.gleif.org/a"))).rejects.toThrow(/asked us to slow down/);
    await expect(busy.ask(get("https://api.gleif.org/b"))).rejects.toThrow(/about 10 minutes/);
    expect(busy.asked).toHaveLength(1);
    // a site may name a time instead of a number of seconds
    rmSync(path.join(work, "outside-times.json"), { force: true });
    const later = world(() => new Response("", { status: 429, headers: { "retry-after": "Wed, 23 Dec 2026 15:00:00 GMT" } }));
    await expect(later.ask(get("https://api.gleif.org/a"))).rejects.toThrow(/about 180 minutes/);
    const moved = world(() => new Response("", { status: 302, headers: { location: "https://example.com/" } }));
    await expect(moved.ask(get("https://web.archive.org/a"))).rejects.toThrow(/has moved/);
    expect(moved.asked[0].init).toMatchObject({ redirect: "manual", credentials: "omit" });
  });
  it("an answer it can't read isn't taken for an empty one", async () => {
    for (const answer of [() => new Response("<html>", { status: 200 }), () => new Response("", { status: 500 }), () => { throw new TypeError("secret detail"); }]) {
      rmSync(path.join(work, "outside-times.json"), { force: true });
      await expect(world(answer).ask(get("https://api.gleif.org/a"))).rejects.toThrow(/Nothing was found out either way/);
    }
  });
  it("tells each site only which program is asking", async () => {
    const { ask, asked } = world(() => json({}));
    await ask(get("https://api.gleif.org/a"));
    expect(asked[0].init.headers).toEqual({ "user-agent": "civic-trace-prototype (public records research)", accept: "application/json" });
  });
});

describe("the outside server", () => {
  let software = "";
  beforeAll(() => void (software = money.searchOrganisations("fabricated software")[0].slug));
  it("no tool takes a person's name, and each says it goes online", async () => {
    const { client, close } = await connect(outsideServer(world(() => json({})).ask));
    const { tools } = await client.listTools();
    expect(tools.map((t) => Object.keys(t.inputSchema.properties ?? {}).join())).toEqual(["slug", "slug", "slug", "lei", "slug", "slug", "slug", "url,charity"]);
    expect(tools.every((t) => t.annotations?.openWorldHint === true && t.annotations.readOnlyHint === true)).toBe(true);
    await close();
  });

  it("won't look up a firm whose name may be a person's, whatever its size, or one we don't know", async () => {
    const { ask, asked } = world(() => json({}));
    const { call, close } = await connect(outsideServer(ask));
    const slugs = [PERSON_FIRM.split(" ")[1], "Pretend Pumps"].map((name) => money.searchOrganisations(name)[0].slug);
    for (const tool of ["find_federal_contracts", "find_federal_grants", "find_company", "find_offshore_company", "find_court_decisions", "find_alberta_news"]) {
      for (const slug of slugs) expect((await call(tool, { slug })).text).toMatch(/isn't sent to other sites\. A person can look it up by hand: https:/);
      expect((await call(tool, { slug: "zephyrine-quillfeather" })).text).toMatch(/No organisation in our records/);
    }
    expect(asked).toEqual([]);
    await close();
  });

  const contract = (over: Record<string, string | null> = {}) => ({ reference_number: "R-1", procurement_id: "P-1", vendor_name: "FABRICATED SOFTWARE INC.", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", contract_date: "2024-05-01", contract_value: "100000.10", original_value: "100000.10", solicitation_procedure: "TN", number_of_bids: null, reporting_period: "2024-2025-Q1", instrument_type: "C", ...over });
  const contractsFor = async (slug: string, rows: Record<string, string | null>[]) => {
    const { ask, asked } = world(() => json(federal(rows)));
    const { call, close } = await connect(outsideServer(ask));
    const answer = await call("find_federal_contracts", { slug });
    await close();
    return { ...answer, sent: asked.map((a) => a.url) };
  };

  it("counts a federal contract once, and keeps other names to itself", async () => {
    const { data, text, sent } = await contractsFor(software, [
      contract(),
      // the same contract, reported later under another spelling
      contract({ reference_number: "R-2", vendor_name: "Fabricated Software Incorporated", contract_value: "150000.00", instrument_type: "A", reporting_period: "2024-2025-Q3" }),
      contract({ procurement_id: "P-2", vendor_name: "Fabricated Software Inc.|Logiciel inventé", contract_value: "5" }),
      contract({ procurement_id: "P-4", vendor_name: "Fabricated Software Inc. / Pretend Paving Ltd.", contract_value: "7" }),
      contract({ procurement_id: "P-3", vendor_name: "Zephyrine Quillfeather Fabricated Software" }),
      contract({ procurement_id: "P-5", vendor_name: "Fabricated Software (Ontario)" }),
    ]);
    expect(data).toMatchObject({ contracts: 3, cents: 150_012_00, rowsUnderOtherNames: 2, complete: true, callAgain: false, searchedFor: ["fabricated software"], andAnotherName: { count: 1, cents: 7_00 }, centsOnThisComputer: 150_000_00, byDepartment: [{ department: "Pretend Canada", count: 3 }] });
    expect(text).not.toMatch(/quillfeather|paving/i);
    expect([sent[0].host, sent[0].searchParams.get("q"), sent[0].searchParams.has("sort")]).toEqual(["open.canada.ca", `{"vendor_name":"'fabricated software'"}`, false]);
    expect(sent[0].searchParams.get("fields")).not.toMatch(/buyer_name|postal/);
  });

  it("matches a name whatever its capitals and brackets, and leaves out a namesake in another province", async () => {
    const db = new DatabaseSync(path.join(work, "a.db"));
    const id = (db.prepare("SELECT id FROM org WHERE slug = ?").get(software) as { id: number }).id;
    const named = async (ours: string, vendor_name: string) => {
      rmSync(path.join(work, "outside-times.json"), { force: true });
      db.prepare("DELETE FROM alias WHERE org_id = ? AND name LIKE 'Pretend Science%'").run(id);
      db.prepare("INSERT INTO alias (org_id, name, score, records) VALUES (?, ?, 1, 1)").run(id, ours);
      return (await contractsFor(software, [contract({ vendor_name })])).data.contracts;
    };
    const both = async (ours: string, theirs: string) => [await named(ours, theirs), await named(ours, theirs.toUpperCase()), await named(`Pretend Science${ours.slice(15).toUpperCase()}`, theirs)];
    expect(await both("Pretend Science (Canada) Inc.", "Pretend Science (Canada) Inc.")).toEqual([1, 1, 1]);
    expect(await both("Pretend Science (Canada) Inc.", "Pretend Science Inc.")).toEqual([0, 0, 0]);
    expect(await both("Pretend Science (PSI) Ltd.", "Pretend Science Ltd.")).toEqual([1, 1, 1]);
    expect(await both("Pretend Science (East) Ltd.", "Pretend Science (West) Ltd.")).toEqual([0, 0, 0]);
    for (const place of ["(BC) Ltd.", "(Quebec) Inc.", "(Yukon) Ltd", "(USA), Inc.", "Inc. (Ontario)"]) expect(await named("Pretend Science Inc.", `Pretend Science ${place}`), place).toBe(0);
    db.prepare("DELETE FROM alias WHERE org_id = ? AND name LIKE 'Pretend Science%'").run(id);
    db.close();
  });

  it("counts what was bought by card in each quarter, and never shows the file's comments", async () => {
    const quarter = (contract_date: string, value: string, reporting_period: string) => contract({ procurement_id: "5500", contract_date, contract_value: value, original_value: value, reporting_period, comments_en: "Acquisition card transaction(s) against a contractual arrangement. Ask Zephyrine Quillfeather." });
    const { data, text } = await contractsFor(software, [quarter("2024-01-18", "1500000", "2023-2024-Q4"), quarter("2024-04-04", "280000", "2024-2025-Q1"), quarter("2024-07-05", "310000", "2024-2025-Q2"), quarter("2024-07-05", "310500", "2024-2025-Q3")]);
    expect(data).toMatchObject({ contracts: 3, cents: 2_090_500_00 });
    expect(text).not.toMatch(/quillfeather|acquisition card/i);
  });

  it("asks for a name with an apostrophe, and says when a name can't be searched", async () => {
    const db = new DatabaseSync(path.join(work, "a.db"));
    const add = (id: number, name: string, slug: string) => {
      const like = db.prepare("SELECT * FROM org WHERE slug = ?").get(software) as Record<string, string | number | null>;
      const row = { ...like, id, name, slug };
      db.prepare(`INSERT INTO org (${Object.keys(row).map((c) => `"${c}"`).join(", ")}) VALUES (${Object.keys(row).map(() => "?").join(", ")})`).run(...Object.values(row));
    };
    add(9001, "Pretend's Bakery Ltd.", "pretends-bakery");
    add(9002, "Q Z Ltd.", "q-z");
    add(9003, "Pretend Paving ULC", "pretend-paving");
    add(9004, "Pretend Paving Ltd.", "pretend-paving-9004");
    db.close();
    expect((await contractsFor("pretends-bakery", [contract({ vendor_name: "PRETENDS BAKERY LTD" })])).data).toMatchObject({ contracts: 1, searchedFor: ["pretend s bakery"] });
    const none = await contractsFor("q-z", []);
    expect([none.text, none.sent]).toEqual([expect.stringContaining("ignores single letters"), []]);
    // two organisations here differ only by their legal ending, so a row counts only with the right one
    const same = await contractsFor("pretend-paving", [contract({ vendor_name: "Pretend Paving ULC" }), contract({ procurement_id: "P-2", vendor_name: "PRETEND PAVING LTD." })]);
    expect(same.data).toMatchObject({ contracts: 1, rowsUnderOtherNames: 1, otherOrganisationsWithThisName: ["Pretend Paving Ltd."] });
  });

  it("reads a long answer page by page over several calls, and won't call it complete before then", async () => {
    const row = (n: number) => ({ _id: n, reference_number: `R-${n}`, procurement_id: `P-${n}`, vendor_name: "Fabricated Software Inc.", owner_org: "ex", owner_org_title: "Pretend Canada", contract_date: "2024-05-01", contract_value: "1.00", original_value: "1.00", solicitation_procedure: null, number_of_bids: null, reporting_period: "2024-2025-Q1", instrument_type: "C" });
    const { ask, asked } = world((url) => {
      const from = Number(url.searchParams.get("offset"));
      return json({ success: true, result: { total: 2500, records: Array.from({ length: Math.min(1000, 2500 - from) }, (_, i) => row(from === 2000 && i === 0 ? 1999 : from + i)) } });
    });
    // the real clock decides when a call has gone on long enough
    const clock = vi.spyOn(Date, "now").mockImplementation(() => Date.parse("2026-12-23T12:00:00Z") + asked.length * 20_000);
    const { call, close } = await connect(outsideServer(ask));
    const [first, second] = [await call("find_federal_contracts", { slug: software }), await call("find_federal_contracts", { slug: software })];
    clock.mockRestore();
    expect(first.data).toMatchObject({ complete: false, callAgain: true, contracts: 2000, progress: expect.stringContaining("500 of 2500 rows are still to be read") });
    // the last page repeated a row instead of giving a new one, as the real site does
    expect(second.data).toMatchObject({ complete: true, contracts: 2499, cents: 2499_00, progress: expect.stringContaining("skipped 1 of 2500 rows") });
    expect(asked.map((a) => a.url.searchParams.get("offset"))).toEqual(["0", "1000", "2000"]);
    await close();
  });

  it("stops when the site gives nothing more, and doesn't call that a total or ask for another try", async () => {
    const { ask, asked } = world((url) => json({ success: true, result: { total: 900, records: url.searchParams.get("offset") === "0" ? Array.from({ length: 400 }, (_, i) => ({ _id: i + 1, ...contract({ procurement_id: `P-${i}` }) })) : [] } }));
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("find_federal_contracts", { slug: software })).data).toMatchObject({ complete: false, callAgain: false, progress: expect.stringContaining("only 400 of 900 rows, and asking again won't help") });
    expect(asked.map((a) => a.url.searchParams.get("offset"))).toEqual(["0", "400"]);
    await close();
  });

  const grant = (over: Record<string, string | null>) => ({ ref_number: "G-1", amendment_number: "0", agreement_number: "1", recipient_type: "F", recipient_legal_name: "Fabricated Software Inc.", recipient_province: "AB", recipient_city: "Nowhere", owner_org_title: "Pretend Canada", prog_name_en: "Pretend fund", agreement_value: "1000.00", agreement_start_date: "2024-05-01", agreement_end_date: null, amendment_date: null, ...over });
  const grantsFor = async (rows: Record<string, string | null>[]) => {
    rmSync(path.join(work, "outside-times.json"), { force: true });
    const { ask, asked } = world(() => json(federal(rows)));
    const { call, close } = await connect(outsideServer(ask));
    const { data } = await call("find_federal_grants", { slug: software });
    await close();
    return { data, sent: asked[0].url };
  };
  it("takes agreements that only share a number as two, and says when an amount can't be read", async () => {
    const { data } = await grantsFor([
      grant({}),
      // another department's agreement with the same number, for something else
      grant({ ref_number: "G-7", owner_org_title: "Imaginary Canada", prog_name_en: "Other fund", agreement_start_date: "2021-01-01", recipient_province: "ON", agreement_value: "$2,000.00" }),
      // no number is not a number two agreements can share
      ...["N/A", "n/a", "-", "none"].map((agreement_number, i) => grant({ ref_number: `G-1${i}`, agreement_number, agreement_value: "1" })),
      // the latest change has no amount, so the one before it counts
      grant({ ref_number: "G-20", agreement_number: "20", agreement_value: "50" }),
      grant({ ref_number: "G-20", agreement_number: "20", amendment_number: "1", agreement_value: "" }),
      grant({ ref_number: "G-21", agreement_number: "21", agreement_value: "see note" }),
    ]);
    // one department can use a number twice. A change goes with the agreement it fits, whichever comes first in the file
    const twice = { agreement_number: "30", agreement_start_date: "2024-06-01", prog_name_en: "Pretend housing" };
    const shared = await grantsFor([
      grant({ ref_number: "G-32", ...twice, amendment_number: "1", agreement_value: "1600.00" }),
      grant({ ref_number: "G-30", agreement_number: "30", agreement_value: "4000.00" }),
      grant({ ref_number: "G-31", ...twice, agreement_value: "1500.00" }),
    ]);
    expect(shared.data).toMatchObject({ agreements: 2, cents: 5600_00 });
    // entered in two parts, then changed to their sum. Another is listed again under its department's new name
    const part = (ref_number: string, agreement_start_date: string, agreement_value: string, more = {}) => grant({ ref_number, agreement_number: "40", agreement_start_date, prog_name_en: "", agreement_value, ...more });
    const parts = await grantsFor([
      part("G-42", "2018-04-01", "7500.00", { amendment_number: "1" }), part("G-41", "2013-04-01", "2500.00"), part("G-40", "2011-04-01", "5000.00"),
      part("G-50", "2015-04-01", "900.00", { agreement_number: "50" }), part("G-50", "2015-04-01", "900.00", { agreement_number: "50", owner_org_title: "Pretend Canada, renamed" }),
    ]);
    expect(parts.data).toMatchObject({ agreements: 2, cents: 8400_00 });
    expect(data).toMatchObject({ agreements: 7, cents: 3054_00, withNoReadableAmount: 1, byProvince: [{ province: "ON", cents: 2000_00 }, { province: "AB", cents: 1054_00 }] });
  });

  it("takes the latest amendment of a federal grant, and drops rows marked as people", async () => {
    const { ask, asked } = world(() => json(federal([grant({ amendment_number: "10", agreement_value: "3000.00" }), grant({ ref_number: "G-9", amendment_number: "2", agreement_value: "2000.00", owner_org_title: "Pretend Canada, before it was renamed" }), grant({}), grant({ ref_number: "G-2", agreement_number: "2", recipient_type: "P", agreement_value: "9999.00" }), grant({ ref_number: "G-3", agreement_number: null, agreement_value: "7.00" })])));
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("find_federal_grants", { slug: software })).data).toMatchObject({ agreements: 2, cents: 3007_00, largest: [{ reference: "G-1", amendments: 10 }, { reference: "G-3" }] });
    expect(asked[0].url.searchParams.get("fields")).not.toMatch(/postal|operating_name|description/);
    await close();
  });

  it("finds a company by our own name for it, and never shows a name that may be a person's", async () => {
    const list = [
      company(LEI, "Fabricated Software Inc."),
      company(PARENT, "Zephyrine Quillfeather", { category: "SOLE_PROPRIETOR" }),
      company(PARENT, "Fabricated Hardware Inc."),
      company(OTHER, "Renamed Example Inc.", { otherNames: [{ name: "Fabricated Software Inc.", type: "PREVIOUS_LEGAL_NAME" }, { name: "Oswin Pennywhisk Ltd.", type: "PREVIOUS_LEGAL_NAME" }] }),
      company(PARENT, "Tobias Wimplethorpe Holdings Ltd.", { otherNames: [{ name: "Fabricated Software Inc.", type: "PREVIOUS_LEGAL_NAME" }] }),
    ];
    const { ask, asked } = world(() => json({ meta: { pagination: { total: list.length } }, data: list }));
    const { call, close } = await connect(outsideServer(ask));
    const { data, text } = await call("find_company", { slug: software });
    expect(data).toMatchObject({
      complete: true,
      sameName: [{ lei: LEI, name: "Fabricated Software Inc.", headOffice: "Nowhere, CA-AB, CA", registeredAs: "2010000001" }, { name: "Renamed Example Inc.", otherNames: [{ is: "former legal name" }] }, { name: "A company whose name may be a person's (not shown)", page: expect.stringContaining(PARENT) }],
      sameNameInAll: 3,
      underOtherNames: 2,
    });
    expect(text).not.toMatch(/quillfeather|wimplethorpe|pennywhisk|Pretend Street|T0T|Hardware/i);
    expect(asked).toHaveLength(1);
    await close();
  });

  it("reads a long list of companies page by page, and says what it didn't read", async () => {
    const page = (n: number) => Array.from({ length: 100 }, (_, i) => company(LEI, n === 3 && i === 0 ? "Fabricated Software Inc." : `Pretend ${n}-${i} Inc.`));
    const { ask, asked } = world((url) => json({ meta: { pagination: { total: 730 } }, data: page(Number(url.searchParams.get("page[number]"))) }));
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("find_company", { slug: software })).data).toMatchObject({ complete: false, sameNameInAll: 1, notRead: 230, notes: [expect.stringContaining("Only the first 500 of 730"), expect.anything(), expect.anything(), expect.anything(), expect.anything()] });
    expect(asked).toHaveLength(5);
    await close();
  });

  const parents = { "direct-parent": { links: { "lei-record": `https://api.gleif.org/api/v1/lei-records/${LEI}/direct-parent` } }, "ultimate-parent": { links: { "reporting-exception": `https://evil.example/${LEI}` } } };
  const register = (over: (url: URL) => Response | null = () => null) => (url: URL) => {
    const other = over(url);
    if (other) return other;
    if (url.searchParams.has("filter[entity.names]")) return json({ data: [company(LEI, "Fabricated Software Inc.")] });
    const data = url.pathname.endsWith("direct-children") ? [company(OTHER, "Pretend Offshoot Ltd."), company(OTHER, "Tobias Wimplethorpe", { category: "SOLE_PROPRIETOR" }), company(OTHER, "Oswin Pennywhisk Paving Ltd.")] : url.pathname.endsWith("exception") ? { attributes: { reason: "NATURAL_PERSONS" } } : url.pathname.endsWith("direct-parent") ? company(PARENT, "Pretend Holdings Corp.") : company(LEI, "Fabricated Software Inc.", {}, parents);
    return json({ data });
  };

  it("says why there is no parent in the register's own terms, and never that nobody owns it", async () => {
    const { ask, asked } = world(register());
    const { call, close } = await connect(outsideServer(ask));
    // only a company an answer has already led to can be followed
    expect((await call("get_company_family", { lei: LEI })).text).toMatch(/Use find_company first/);
    expect(asked).toEqual([]);
    await call("find_company", { slug: software });
    const { data, text } = await call("get_company_family", { lei: LEI.toLowerCase() });
    expect(text).not.toMatch(/Wimplethorpe|Pennywhisk/);
    expect(data).toMatchObject({ company: { name: "Fabricated Software Inc." }, subsidiaries: [{ name: "Pretend Offshoot Ltd." }, { name: "A company whose name may be a person's (not shown)" }], directParent: { company: { name: "Pretend Holdings Corp." } }, topParent: { company: null, why: "It says people control it, not another company. GLEIF doesn't name them." } });
    // the address is built here, never taken from the answer
    expect(new Set(asked.map((a) => a.url.host))).toEqual(new Set(["api.gleif.org"]));
    expect((await call("get_company_family", { lei: "../../etc" })).error).toBe(true);
    // the parent just shown can be followed in turn
    expect((await call("get_company_family", { lei: PARENT })).text).not.toMatch(/Use find_company first/);
    await close();
  });

  it("a register that has nothing says only that, and a changed answer isn't taken for nothing", async () => {
    const family = async (over: (url: URL) => Response | null) => {
      const { ask } = world(register(over));
      const { call, close } = await connect(outsideServer(ask));
      await call("find_company", { slug: software });
      const answer = await call("get_company_family", { lei: LEI });
      await close();
      rmSync(path.join(work, "outside-times.json"), { force: true });
      return answer;
    };
    const at = (end: string, response: () => Response) => (url: URL) => (url.pathname.endsWith(end) ? response() : null);
    const gone = () => new Response("", { status: 404 });
    expect((await family(at(LEI, gone))).text).toBe("GLEIF has no company under that lei.");
    expect((await family(at("/direct-parent", gone))).data).toMatchObject({ directParent: { company: null, why: expect.stringContaining("names a parent") } });
    for (const response of [gone, () => json({ data: { nothing: "we know" } }), () => json({})]) expect((await family(at("direct-children", response))).text).toMatch(/Nothing was found out either way/);
    const { ask } = world(gone);
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("find_company", { slug: software })).text).toMatch(/Nothing was found out either way/);
    await close();
  });

  it("dates old copies of official pages, and of nothing else", async () => {
    const { ask, asked } = world(() => json([["timestamp", "original", "statuscode", "digest"], ["20240102030405", "http://alberta.ca:80/pretend/", "200", "A"], ["20250102030405", "https://www.alberta.ca/pretend", "200", "B"], ["20250202030405", "https://www.alberta.ca/pretend-other", "200", "C"]]));
    const { call, close } = await connect(outsideServer(ask));
    const { data } = await call("find_old_copies", { url: "https://www.alberta.ca/pretend" });
    expect(data.copies).toEqual([{ day: "2025-01-02", open: "https://web.archive.org/web/20250102030405/https://www.alberta.ca/pretend" }, { day: "2024-01-02", open: "https://web.archive.org/web/20240102030405/https://www.alberta.ca/pretend" }]);
    expect(asked[0].url.searchParams.get("matchType")).toBe("exact");
    const refused: [string, RegExp][] = [
      ...["https://www.facebook.com/someone", "http://www.alberta.ca/pretend", "https://www.alberta.ca.example.com/", "https://www.alberta.ca@example.com/", "https://someone:secret@www.alberta.ca/pretend", "https://search.open.canada.ca/contracts/", "https://albertalobbyistregistry.ca/"].map((url): [string, RegExp] => [url, /Only the official sites/]),
      ...["https://www.alberta.ca/search?q=anyone+at+all", "https://www.alberta.ca/pretend#Tobias", "https://www.alberta.ca/pretend?id=Tobias", "https://www.alberta.ca/pretend?constructor=1"].map((url): [string, RegExp] => [url, /Leave out any search words/]),
      ["https://www.alberta.ca/*", /One page at a time/],
      ...["Wilhelmina-Fictionworth.pdf", "WilhelminaFictionworth", "minister_fictionworth_wilhelmina"].map((page): [string, RegExp] => [`https://www.alberta.ca/news/${page}`, /name of someone in office/]),
      ["https://data.calgary.ca/browse/search/anyone%20at%20all", /not a search/],
      ["https://www.alberta.ca/%E0%A4%A", /can't be read/],
    ];
    for (const [url, why] of refused) {
      const { text } = await call("find_old_copies", { url });
      expect(text, url).toMatch(why);
    }
    expect(asked).toHaveLength(1);
    await call("find_old_copies", { url: "https://www.assembly.ab.ca/members/member-information?mid=0123&legl=31" });
    expect(asked).toHaveLength(2);
    await close();
  });

  it("looks up the home page a charity gave on its return, and no other site", async () => {
    const { ask, asked } = world(() => json([["timestamp", "original", "statuscode", "digest"], ["20240102030405", "http://www.invented-learning.example/", "200", "A"]]));
    const { call, close } = await connect(outsideServer(ask));
    const number = "000000001RR0001";
    expect((await call("find_old_copies", { charity: number })).data).toMatchObject({ page: "https://invented-learning.example/", copies: [{ day: "2024-01-02" }] });
    expect(asked[0].url.searchParams.get("url")).toBe("https://invented-learning.example/");
    for (const args of [{}, { charity: number, url: "https://www.alberta.ca/pretend" }]) expect((await call("find_old_copies", args)).text).toMatch(/either url or charity/);
    expect((await call("find_old_copies", { charity: "000000002RR0001" })).text).toMatch(/no website/); // it gave a mailbox
    expect((await call("find_old_copies", { charity: "999999999RR0001" })).text).toMatch(/No charity in our records has that number/);
    expect((await call("find_old_copies", { url: "https://invented-learning.example/" })).text).toMatch(/Only the official sites/);
    expect(asked).toHaveLength(1);
    await close();
  });

  const entity = "https://offshoreleaks.icij.org/schema/oldb/entity";
  const paper = (id: string, name: string, type = entity) => ({ id, name, description: "Entity node extracted from the Pretend Papers - Invented Firm data.", score: 40, match: false, types: [{ id: type, name: "x" }] });
  it("asks the offshore papers for companies only, and passes on what the journalists say about being in them", async () => {
    const { ask, asked } = world(() => json({ q0: { result: [paper("1", "FABRICATED SOFTWARE LIMITED"), paper("2", "Fabricated Software Holdings Pretend Corp"), paper("3", "Unrelated Example Corp"), paper("4", "Zephyrine Quillfeather", entity.replace("entity", "officer"))] } }, { status: 201 }));
    const { call, close } = await connect(outsideServer(ask));
    const { data, text } = await call("find_offshore_company", { slug: software });
    expect(data).toMatchObject({ sameName: [{ name: "FABRICATED SOFTWARE LIMITED", from: "Pretend Papers - Invented Firm", page: "https://offshoreleaks.icij.org/nodes/1" }], itsNameInALongerOne: [{ page: "https://offshoreleaks.icij.org/nodes/2" }], otherNames: 1 });
    expect(text).toContain("not intended to suggest or imply that they have engaged in illegal or improper conduct");
    expect(text).not.toMatch(/Unrelated|Quillfeather|score/);
    expect(asked[0].init.method).toBe("POST");
    expect(JSON.parse(new URLSearchParams(String(asked[0].init.body)).get("queries")!)).toEqual({ q0: { query: "Fabricated Software", limit: 25, type: entity } });
    await close();
  });

  it("lists decisions an organisation is a party to, and hides a party that may be a person", async () => {
    const decision = (name_en: string, over = {}) => ({ dataset: "FC", name_en, citation_en: "2020 FC 1", document_date_en: "2020-01-02T00:00:00+00:00", url_en: "https://decisions.fct-cf.gc.ca/fc-cf/decisions/en/item/1/index.do", upstream_license: "x", ...over });
    const { ask, asked } = world(() => json({ results: [decision("Quillfeather v. Fabricated Software Inc."), decision("Fabricated Software Inc. v. Canada (Attorney General)", { url_en: "https://example.com/" }), decision("Wimplethorpe v. Unrelated Example Corp"), decision("Fabricated Software Inc. (Wimplethorpe) v. Alberta Wimplethorpe"), decision("Pretend Services Ltd. and Wimplethorpe v. Fabricated Software Inc."), decision("Fabricated Software Ltd. v. Mary Church"), decision("Fabricated Software Inc. v. Pretend Union of Pretenders"), { dataset: "FC", name_en: null }] }));
    const { call, close } = await connect(outsideServer(ask));
    const { data, text } = await call("find_court_decisions", { slug: software });
    expect(data.decisions).toMatchObject([{ parties: ["a party not shown, since the name may be a person's", "Fabricated Software Inc."], court: "Federal Court", date: "2020-01-02", page: expect.stringContaining("fct-cf.gc.ca") }, { parties: ["Fabricated Software Inc.", "Canada (Attorney General)"], page: null }, { parties: ["Fabricated Software Inc.", expect.stringContaining("not shown")] }, { parties: [expect.stringContaining("not shown"), "Fabricated Software Inc."] }, { parties: ["Fabricated Software Inc.", expect.stringContaining("not shown")], endingInTheCourtsRecord: "LTD" }, { parties: ["Fabricated Software Inc.", "Pretend Union of Pretenders"] }]);
    expect(text.match(/"endingInTheCourtsRecord":/g)).toHaveLength(1);
    expect(data).toMatchObject({ underOtherNames: 1, withNoNameToRead: 1, notes: expect.arrayContaining([expect.stringContaining("can mean another company")]) });
    expect(text).not.toMatch(/Quillfeather|Wimplethorpe|upstream/);
    expect(asked[0].url.searchParams.get("query")).toBe('"Fabricated Software"');
    await close();
  });

  it("doesn't take court results it can't read for no results", async () => {
    const { ask } = world(() => json({ results: [{ dataset: "FC", title: "Fabricated Software Inc. v. Canada" }] }));
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("find_court_decisions", { slug: software })).text).toMatch(/Nothing was found out either way/);
    await close();
  });

  it("reads the date, title and link of a news release, and leaves the rest of the page behind", async () => {
    const item = (title: string) => `<li><div class="goa-date">September 25, 2025</div><div class="goa-title"><a href="announcements.cfm?xID=ABC-1"  >${title}</a></div><div class="goa-text">Tobias Pennywhisk said so.</div></li>`;
    const page = (items: string) => new Response(`<html><div id="news-feed"><ul>${items}</ul></div></html>`, { headers: { "content-type": "text/html" } });
    const news = async (response: Response) => {
      rmSync(path.join(work, "outside-times.json"), { force: true });
      const { ask, asked } = world(() => response);
      const { call, close } = await connect(outsideServer(ask));
      const answer = await call("find_alberta_news", { slug: software });
      await close();
      return { ...answer, asked };
    };
    const found = await news(page(item("Investing in software &amp; people") + item("Thanking Tobias Pennywhisk")));
    expect(found.data.releases).toEqual([{ date: "2025-09-25", title: "Investing in software & people", page: "https://www.alberta.ca/announcements.cfm?xID=ABC-1" }, { date: "2025-09-25", title: "Title not shown, since it may name a person", page: "https://www.alberta.ca/announcements.cfm?xID=ABC-1" }]);
    expect(found.text).not.toMatch(/Pennywhisk/);
    expect(found.asked[0].init.headers).toMatchObject({ accept: "text/html" });
    expect((await news(new Response(`<div id="news-feed"><p>No Results Found</p></div>`))).data.releases).toEqual([]);
    expect((await news(page(""))).text).toMatch(/Nothing was found out either way/); // an empty page that doesn't say so may only be a new layout
    for (const html of ["<html>something else</html>", `<div id="news-feed"><article><a href="announcements.cfm?xID=ABC-9">Laid out in a new way</a></article></div>`]) expect((await news(new Response(html))).text, html).toMatch(/Nothing was found out either way/);
  });

  it("shows the other side of a case only when all of it is a government or an organisation", () => {
    const person = (name: string) => /quillfeather/i.test(name);
    for (const side of ["Canada", "Canada (Attorney General)", "Canada (Citizenship and Immigration)", "Alberta (Minister of Energy)", "The King", "R.", "M.N.R.", "Her Majesty the Queen in Right of Canada", "City of Pretendville", "Pretend Pipelines Ltd.", "Pretend Services, Inc.", "Pretend Union of Pretenders"]) expect(mayShowParty(side, person), side).toBe(true);
    for (const side of ["Canada (Attorney General) and Fiction", "Alberta Fiction", "Alberta King", "Pretend Ltd. (Fiction)", "Pretend Ltd. c/o Fiction", "Fiction and Pretend Ltd.", "Fiction, Pretend Ltd.", "City of Pretendville and Fiction", "Fiction", "Quillfeather Services Ltd.", ""]) expect(mayShowParty(side, person), side).toBe(false);
  });

  it("asks for a name without its branch or its other name", () => {
    expect(["Pretend Care (Red Deer) Ltd.", "Pretend Care o/a Little Pretenders", "Pretend Care Inc. / Soins Pretend Inc.", "Pretend Care"].map(lookedUpAs)).toEqual(Array(4).fill("Pretend Care"));
    expect(lookedUpAs("Pretend Care (Canada) Inc.")).toBe("Pretend Care Canada");
    expect(lookedUpAs("Up/Down Community League")).toBe("Up/Down Community League");
  });

  it("finds a person's name in a title whatever stands beside it", () => {
    const person = (name: string) => name === "Tobias Pennywhisk";
    for (const title of ["Minister Tobias Pennywhisk Opens Clinic", "Statement from Premier Tobias Pennywhisk", "Tobias Pennywhisk"]) expect(namesSomeone(title, person), title).toBe(true);
    for (const title of ["Investing in software", "Pretend Health Services opens"]) expect(namesSomeone(title, person), title).toBe(false);
  });

  it("an answer it can't read is asked for again, not kept", async () => {
    let answers = 0;
    const { ask, asked } = world(() => json((answers += 1) === 1 ? { rows: "in a new form" } : [["timestamp", "original"], ["20240102030405", "https://www.alberta.ca/pretend"]]));
    const { call, close } = await connect(outsideServer(ask));
    const copies = () => call("find_old_copies", { url: "https://www.alberta.ca/pretend" });
    expect((await copies()).text).toMatch(/Nothing was found out either way/);
    expect((await copies()).data.copies).toHaveLength(1);
    await copies();
    expect(asked).toHaveLength(2);
    await close();
  });

  it("columns in a new order aren't read as no copies", async () => {
    const { ask } = world(() => json([["original", "timestamp"], ["https://www.alberta.ca/pretend", "20240102030405"]]));
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("find_old_copies", { url: "https://www.alberta.ca/pretend" })).text).toMatch(/Nothing was found out either way/);
    await close();
  });

  it("the site list in the documents is the one in the code", () => {
    const readme = readFileSync(path.join(import.meta.dirname, "..", "mcp", "README.md"), "utf8");
    for (const [host, { pause }] of Object.entries(SITES)) expect(readme).toContain(`| \`${host}\` | ${pause} seconds |`);
  });
});
