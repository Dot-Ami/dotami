import { readFileSync, rmSync } from "node:fs";
import path from "node:path";

import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as money from "../lib/money/queries.ts";
import { outsideServer } from "../mcp/outside.ts";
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
    expect(tools.map((t) => t.name)).toEqual(["search_organisations", "get_organisation", "get_supplier_payments", "list_questions", "get_question", "find_public_office", "who_was_minister", "list_sources"]);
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
    const question = (await call("get_question", { id: org.leads[0].id })).data.data as { ordinaryReasons: string[]; nextSteps: { ifStuck: string[] }[]; contracts: unknown[] };
    expect(question.ordinaryReasons.length).toBeGreaterThan(1);
    expect(question.nextSteps.every((s) => s.ifStuck.length > 0)).toBe(true);
    expect(question.contracts).toHaveLength(1);
    expect((await call("get_organisation", { slug: "no-such-thing" })).data.data).toMatch(/Nothing on record/);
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
    expect(all).not.toMatch(/person_named/);
    const slug = money.searchOrganisations(PERSON_FIRM.split(" ")[1])[0].slug;
    expect((await call("get_organisation", { slug })).text).not.toMatch(/person_named/);
    await close();
  });

  it("offices come with what the list leaves out, and never beside a pattern", async () => {
    const { call, close } = await connect(recordsServer);
    const none = await call("find_public_office", { firstName: "Nobody", lastName: "Atall" });
    expect(none.data.data).toMatchObject({ found: [], message: "No public office in our records." });
    expect((none.data.data as { leavesOut: string[] }).leavesOut).toContain("lobbyists");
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
    expect((await client.listTools()).tools).toHaveLength(8);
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
    expect((await outside.client.listTools()).tools.map((t) => t.name)).toEqual(["find_federal_contracts", "find_federal_grants", "find_company", "get_company_family", "find_old_copies"]);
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
  const tools: Tools = { times, now: () => now, sleep: async (ms) => void (now += ms), fetch: async (url, init) => (asked.push({ url, at: now, init }), web(url)) };
  return { tools, asked, ask: politeAsk(tools), pass: (ms: number) => (now += ms), times };
}
const json = (value: unknown, init?: ResponseInit) => new Response(JSON.stringify(value), init);
beforeEach(() => rmSync(path.join(work, "outside-times.json"), { force: true }));

describe("the way out", () => {
  const get = (address: string) => new URL(address);
  it("asks only the sites on the list, over https, and never with a sort", () => {
    const { ask, asked } = world(() => json({}));
    for (const address of ["https://example.com/", "http://open.canada.ca/", "https://open.canada.ca:8443/", "https://user@open.canada.ca/", "https://open.canada.ca.example.com/", "https://127.0.0.1/", "https://constructor/"]) expect(() => ask(get(address)), address).toThrow(/isn't on this tool's list/);
    expect(() => ask(get("https://open.canada.ca/data?q=a&sort=b"))).toThrow(/doesn't allow sorted/);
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
    expect(tools.map((t) => Object.keys(t.inputSchema.properties ?? {}).join())).toEqual(["slug", "slug", "slug", "lei", "url"]);
    expect(tools.every((t) => t.annotations?.openWorldHint === true && t.annotations.readOnlyHint === true)).toBe(true);
    await close();
  });

  it("won't look up a firm that carries its owner's name, or one we don't know", async () => {
    const { ask, asked } = world(() => json({}));
    const { call, close } = await connect(outsideServer(ask));
    const slug = money.searchOrganisations(PERSON_FIRM.split(" ")[1])[0].slug;
    for (const tool of ["find_federal_contracts", "find_federal_grants", "find_company"]) {
      expect((await call(tool, { slug })).text).toMatch(/isn't looked up on other sites/);
      expect((await call(tool, { slug: "zephyrine-quillfeather" })).text).toMatch(/No organisation in our records/);
    }
    expect(asked).toEqual([]);
    await close();
  });

  it("counts a federal contract once, and keeps other names to itself", async () => {
    const contract = (over: Record<string, string | null>) => ({ reference_number: "R-1", procurement_id: "P-1", vendor_name: "FABRICATED SOFTWARE INC.", owner_org: "ex", owner_org_title: "Pretend Canada | Canada imaginaire", contract_date: "2024-05-01", contract_value: "100000.10", original_value: "100000.10", solicitation_procedure: "TN", number_of_bids: null, reporting_period: "2024-2025-Q1", instrument_type: "C", ...over });
    const { ask, asked } = world(() =>
      json(federal([contract({}), contract({ reference_number: "R-2", contract_value: "150000.00", instrument_type: "A", reporting_period: "2024-2025-Q3" }), contract({ procurement_id: "P-2", vendor_name: "Fabricated Software Inc.|Logiciel inventé", contract_value: "5" }), contract({ procurement_id: "P-3", vendor_name: "Zephyrine Quillfeather Fabricated Software" })])),
    );
    const { call, close } = await connect(outsideServer(ask));
    const { data, text } = await call("find_federal_contracts", { slug: software });
    expect(data).toMatchObject({ contracts: 2, cents: 150_005_00, rowsUnderOtherNames: 1, complete: true, centsOnThisComputer: 150_000_00, byDepartment: [{ department: "Pretend Canada", count: 2 }] });
    expect(text).not.toMatch(/quillfeather/i);
    const sent = asked[0].url;
    expect([sent.host, sent.searchParams.get("q"), sent.searchParams.has("sort")]).toEqual(["open.canada.ca", `{"vendor_name":"'FABRICATED SOFTWARE'"}`, false]);
    expect(sent.searchParams.get("fields")).not.toMatch(/buyer_name|postal|comments/);
    await close();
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
    expect(first.data).toMatchObject({ complete: false, contracts: 2000, progress: expect.stringContaining("500 of 2500 rows are still to be read") });
    // the last page repeated a row instead of giving a new one, as the real site does
    expect(second.data).toMatchObject({ complete: true, contracts: 2499, cents: 2499_00, progress: expect.stringContaining("skipped 1 of 2500 rows") });
    expect(asked.map((a) => a.url.searchParams.get("offset"))).toEqual(["0", "1000", "2000"]);
    await close();
  });

  it("takes the latest amendment of a federal grant, and drops rows marked as people", async () => {
    const grant = (over: Record<string, string | null>) => ({ ref_number: "G-1", amendment_number: "0", agreement_number: "1", recipient_type: "F", recipient_legal_name: "Fabricated Software Inc.", owner_org_title: "Pretend Canada", prog_name_en: "Pretend fund", agreement_value: "1000.00", agreement_start_date: "2024-05-01", agreement_end_date: null, amendment_date: null, ...over });
    const { ask, asked } = world(() => json(federal([grant({ amendment_number: "10", agreement_value: "3000.00" }), grant({ ref_number: "G-9", amendment_number: "2", agreement_value: "2000.00", owner_org_title: "Pretend Canada, before it was renamed" }), grant({}), grant({ ref_number: "G-2", agreement_number: "2", recipient_type: "P", agreement_value: "9999.00" }), grant({ ref_number: "G-3", agreement_number: null, agreement_value: "7.00" })])));
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("find_federal_grants", { slug: software })).data).toMatchObject({ agreements: 2, cents: 3007_00, largest: [{ reference: "G-1", amendments: 10 }, { reference: "G-3" }] });
    expect(asked[0].url.searchParams.get("fields")).not.toMatch(/postal|operating_name|description/);
    await close();
  });

  it("finds a company by our own name for it, and never lists a person trading alone", async () => {
    const { ask } = world(() => json({ meta: { pagination: { total: 80 } }, data: [company(LEI, "Fabricated Software Inc."), company(PARENT, "Zephyrine Quillfeather", { category: "SOLE_PROPRIETOR" }), company(PARENT, "Fabricated Hardware Inc."), company(OTHER, "Renamed Example Inc.", { otherNames: [{ name: "Fabricated Software Inc.", type: "PREVIOUS_LEGAL_NAME" }] })] }));
    const { call, close } = await connect(outsideServer(ask));
    const { data, text } = await call("find_company", { slug: software });
    expect(data).toMatchObject({ sameName: [{ lei: LEI, name: "Fabricated Software Inc.", headOffice: "Nowhere, CA-AB, CA", registeredAs: "2010000001" }, { name: "Renamed Example Inc.", otherNames: [{ is: "former legal name" }] }], underOtherNames: 78 });
    expect(text).not.toMatch(/quillfeather|Pretend Street|T0T|Hardware/i);
    await close();
  });

  it("says why there is no parent in the register's own terms, and never that nobody owns it", async () => {
    const parents = { "direct-parent": { links: { "lei-record": `https://api.gleif.org/api/v1/lei-records/${LEI}/direct-parent` } }, "ultimate-parent": { links: { "reporting-exception": `https://evil.example/${LEI}` } } };
    const { ask, asked } = world((url) => json({ data: url.pathname.endsWith("direct-children") ? [company(OTHER, "Pretend Offshoot Ltd."), company(OTHER, "Tobias Wimplethorpe", { category: "SOLE_PROPRIETOR" })] : url.pathname.endsWith("exception") ? { attributes: { reason: "NATURAL_PERSONS" } } : url.pathname.endsWith("direct-parent") ? company(PARENT, "Pretend Holdings Corp.") : company(LEI, "Fabricated Software Inc.", {}, parents) }));
    const { call, close } = await connect(outsideServer(ask));
    const { data, text } = await call("get_company_family", { lei: LEI.toLowerCase() });
    expect(text).not.toMatch(/Wimplethorpe/);
    expect(data).toMatchObject({ subsidiaries: [{ name: "Pretend Offshoot Ltd." }], directParent: { company: { name: "Pretend Holdings Corp." } }, topParent: { company: null, why: "It says people control it, not another company. GLEIF doesn't name them." } });
    // the address is built here, never taken from the answer
    expect(new Set(asked.map((a) => a.url.host))).toEqual(new Set(["api.gleif.org"]));
    expect((await call("get_company_family", { lei: "../../etc" })).error).toBe(true);
    await close();
  });

  it("a register that has nothing says only that", async () => {
    const { ask } = world(() => new Response("", { status: 404 }));
    const { call, close } = await connect(outsideServer(ask));
    expect((await call("get_company_family", { lei: LEI })).text).toBe("GLEIF has no company under that lei.");
    await close();
  });

  it("dates old copies of official pages, and of nothing else", async () => {
    const { ask, asked } = world(() => json([["timestamp", "original", "statuscode", "digest"], ["20240102030405", "https://www.alberta.ca/pretend", "200", "A"], ["20250102030405", "https://www.alberta.ca/pretend", "200", "B"]]));
    const { call, close } = await connect(outsideServer(ask));
    const { data } = await call("find_old_copies", { url: "https://www.alberta.ca/pretend" });
    expect((data.copies as { day: string }[]).map((c) => c.day)).toEqual(["2025-01-02", "2024-01-02"]);
    for (const url of ["https://www.facebook.com/someone", "http://www.alberta.ca/pretend", "https://www.alberta.ca.example.com/", "https://www.alberta.ca@example.com/"]) expect((await call("find_old_copies", { url })).text, url).toMatch(/Only the official sites/);
    expect(asked).toHaveLength(1);
    await close();
  });

  it("the site list in the documents is the one in the code", () => {
    const readme = readFileSync(path.join(import.meta.dirname, "..", "mcp", "README.md"), "utf8");
    for (const [host, { pause }] of Object.entries(SITES)) expect(readme).toContain(`| \`${host}\` | ${pause} seconds |`);
  });
});
