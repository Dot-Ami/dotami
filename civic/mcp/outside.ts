import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { nameParts } from "../lib/money/names.ts";
import { isBuilt, organisation, type Organisation } from "../lib/money/queries.ts";
import { latestFederal } from "../pipeline/build.ts";
import type { Ask } from "./polite.ts";
import { LIMITS, Trouble, answer, tool } from "./shared.ts";

/**
 * Public registers beyond this computer, asked about organisations only. No tool here takes a
 * person's name. What goes out is the name of an organisation already in our records, a company's
 * registered number, or the address of an official page. A firm that may carry its owner's name is
 * never looked up. What comes back is cut to the fields named here before a model sees it.
 */
const INSTRUCTIONS = `Public registers on other sites, about organisations in this computer's records: federal contracts and grants, company registration and parent companies, and old copies of official pages. Read only.

- Find the organisation with the civic-trace-records tools first, and pass its slug.
- Each call sends that organisation's name, or the address asked about, to the site named in the tool. Nothing else goes.
- A federal answer with complete: false is part of the picture. Call the tool again until it's complete before giving a total.
- The sites ask for pauses, up to 20 seconds between requests, so a call can take a while. Don't run several at once.
- A name match isn't proof that it's the same organisation. Compare the city, province and registered number, and say what matched.
- "Nothing found" and "no parent on file" mean only that. Say so, and never read them as hiding something.

${LIMITS}`;

const outside = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;
const slugField = z.string().trim().min(2).max(120).describe("The organisation's slug from search_organisations");

const keyOf = (name: string) => nameParts(name).key;
/** Federal names often hold both languages: "Name|Nom" or "Name / Nom". */
const halves = (name: string) => [name, ...name.split(/\s*\|\s*|\s+\/\s+/)].filter(Boolean);

function known(slug: string): Organisation {
  if (!isBuilt()) throw new Trouble("The records aren't on this computer yet. In the civic folder, run: npm run data");
  const org = organisation(slug);
  if (!org) throw new Trouble("No organisation in our records has that slug. Use search_organisations first.");
  if (org.person_named) throw new Trouble("This firm may carry its owner's name, so it isn't looked up on other sites.");
  return org;
}
/** Is this name one that our records already join to the organisation? */
function sameName(org: Organisation) {
  const keys = new Set([org.name, ...org.spellings.map((s) => s.name)].map(keyOf));
  return (name: string) => halves(name).some((half) => keys.has(keyOf(half)));
}
/** A name as written, without "Ltd." and the like at the end, so other ways of ending it come up too. */
const bareName = (name: string) => {
  let bare = name.replace(/["'’\\|&!:*()<>]+/g, " ").replace(/\s+/g, " ").trim();
  for (let last = ""; bare !== last; ) {
    last = bare;
    bare = bare.replace(/[\s,]+(?:ltd|limited|ltee|ltée|limitée|inc|incorporated|corp|corporation|llp|ulc|llc|lp|co)\.?$/i, "");
  }
  return bare;
};
/**
 * The spellings to ask the federal files for, each as a phrase, any one of which will do. The search
 * drops single letters, so "S I Systems" would bring back every company called "systems": a
 * spelling like that is asked for only when there is no other.
 */
function spellings(org: Organisation): string {
  const all = [...new Map([org.name, ...org.spellings.map((s) => s.name)].map((name) => [bareName(name).toLowerCase(), bareName(name)])).values()].filter((name) => /[\p{L}\d]{2}|\p{L}\.\p{L}/u.test(name));
  const whole = all.filter((name) => !/(?:^|\s)\p{L}\.?(?=\s|$)/u.test(name));
  return (whole.length ? whole : all).slice(0, 12).map((name) => `'${name}'`).join(" | ");
}

const DATASTORE = "https://open.canada.ca/data/api/3/action/datastore_search";
/** The site gives this many rows at most, whatever is asked for. */
const PAGE = 1000;
/** With a 20-second pause a request, about three pages fit before a program such as Claude stops waiting. */
const LONG_ENOUGH = 25_000;
const rowsAnswer = z.object({ success: z.literal(true), result: z.object({ total: z.number(), records: z.array(z.record(z.string(), z.union([z.string(), z.number()]).nullable())) }) });
type FederalRow = Record<string, string>;

/**
 * Rows of one federal table whose `column` names this organisation. A long answer is read over
 * several calls: pages already read are kept by `ask`, so each call picks up where the last stopped.
 */
async function federalRows(ask: Ask, org: Organisation, resource: string, column: string, fields: string[], signal?: AbortSignal) {
  const started = Date.now();
  const found = new Map<string, FederalRow>(); // by the site's own row number, in case two pages overlap
  let [total, readAt] = [0, ""];
  let offset = 0;
  for (; offset === 0 || (offset < total && Date.now() - started < LONG_ENOUGH); offset += PAGE) {
    const address = new URL(DATASTORE);
    address.search = new URLSearchParams({ resource_id: resource, q: JSON.stringify({ [column]: spellings(org) }), plain: "false", fields: ["_id", column, ...fields].join(","), limit: String(PAGE), offset: String(offset) }).toString();
    const page = await ask(address, signal);
    const read = rowsAnswer.safeParse(page.data);
    if (!read.success) throw new Trouble("Canada's open data site has changed its answer. The tool needs updating.");
    total = read.data.result.total;
    readAt ||= page.readAt;
    for (const r of read.data.result.records) found.set(String(r._id), Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")])));
  }
  const same = sameName(org);
  const rows = [...found.values()];
  const kept = rows.filter((r) => same(r[column]));
  // Names we can't match stay behind: one of them could be a person's.
  const missing = Math.max(0, total - rows.length);
  const complete = offset >= total;
  const progress = !complete
    ? `NOT COMPLETE: ${missing} of ${total} rows are still to be read, so don't give these totals. Call this again with the same slug to read on.`
    : missing === 0
      ? "Every row was read."
      : `Every page was read, but the site skipped ${missing} of ${total} rows between pages, so totals may be slightly low.`;
  return { kept, readAt, leftOut: rows.length - kept.length, complete, progress };
}
const english = (text: string) => text.split("|")[0].trim();
const inCents = (value: string) => (/^-?\d+(\.\d+)?$/.test(value) ? Math.round(Number(value) * 100) : null);
const sum = (rows: { cents: number }[]) => rows.reduce((total, r) => total + r.cents, 0);
function byDepartment(rows: { department: string; cents: number }[]) {
  const totals = new Map<string, { department: string; count: number; cents: number }>();
  for (const r of rows) {
    const t = totals.get(r.department) ?? { department: r.department, count: 0, cents: 0 };
    totals.set(r.department, { ...t, count: t.count + 1, cents: t.cents + r.cents });
  }
  return [...totals.values()].sort((a, b) => b.cents - a.cents);
}

const CONTRACTS = { id: "fac950c0-00d5-4ec1-a4d3-9cbebf98a305", page: "https://search.open.canada.ca/contracts/" };
const GRANTS = { id: "1d15a62f-5656-49ad-8c88-f40ce689d831", page: "https://search.open.canada.ca/grants/" };

const LEI = /^[0-9A-Z]{18}[0-9]{2}$/;
const place = z.object({ city: z.string().nullish(), region: z.string().nullish(), country: z.string().nullish() }).nullish();
const link = z.object({ links: z.record(z.string(), z.string()).optional() }).optional();
const company = z.object({
  attributes: z.object({
    lei: z.string(),
    entity: z.object({ legalName: z.object({ name: z.string() }), otherNames: z.array(z.object({ name: z.string(), type: z.string().nullish() })).nullish(), successorEntities: z.array(z.object({ lei: z.string().nullish(), name: z.string().nullish() })).nullish(), headquartersAddress: place, jurisdiction: z.string().nullish(), category: z.string().nullish(), status: z.string().nullish(), registeredAs: z.string().nullish(), creationDate: z.string().nullish() }),
    registration: z.object({ status: z.string().nullish(), lastUpdateDate: z.string().nullish() }).nullish(),
  }),
  relationships: z.object({ "direct-parent": link, "ultimate-parent": link }).nullish(),
});
type Company = z.infer<typeof company>;
/** Why a company names no parent, in GLEIF's codes. */
const NO_PARENT: Record<string, string> = {
  NO_KNOWN_PERSON: "It says no one person or company is known to control it, which is usual when many people hold its shares.",
  NATURAL_PERSONS: "It says people control it, not another company. GLEIF doesn't name them.",
  NON_CONSOLIDATING: "It says it has a parent that doesn't put it in its accounts.",
  NO_LEI: "It says its parent has no such number, so the parent isn't named here.",
  NON_PUBLIC: "It says it can't make its parent public.",
};

const OTHER_NAME: Record<string, string> = { PREVIOUS_LEGAL_NAME: "former legal name", TRADING_OR_OPERATING_NAME: "trading name", ALTERNATIVE_LANGUAGE_LEGAL_NAME: "legal name in another language" };

const companyFacts = ({ attributes: { lei, entity, registration } }: Company) => ({
  lei,
  name: entity.legalName.name,
  otherNames: (entity.otherNames ?? []).slice(0, 10).map((o) => ({ name: o.name, is: OTHER_NAME[o.type ?? ""] ?? "another name" })),
  jurisdiction: entity.jurisdiction ?? null,
  registeredAs: entity.registeredAs ?? null,
  status: entity.status ?? null,
  replacedBy: (entity.successorEntities ?? []).slice(0, 5).map((s) => s.lei ?? s.name ?? "").filter(Boolean),
  created: entity.creationDate?.slice(0, 10) ?? null,
  headOffice: [entity.headquartersAddress?.city, entity.headquartersAddress?.region, entity.headquartersAddress?.country].filter(Boolean).join(", ") || null,
  recordStatus: registration?.status ?? null,
  recordUpdated: registration?.lastUpdateDate?.slice(0, 10) ?? null,
  page: `https://search.gleif.org/#/record/${lei}`,
});
/** One person trading under their own name can have an entry. We don't show those. */
const notAPerson = (c: Company) => c.attributes.entity.category !== "SOLE_PROPRIETOR";

/** Official pages an old copy may be looked up for: the publishers in our own source list, and the registers we link to. */
const OFFICIAL = new Set(["www.alberta.ca", "open.alberta.ca", "purchasing.alberta.ca", "www.assembly.ab.ca", "www.oag.ab.ca", "www.ethicscommissioner.ab.ca", "www.elections.ab.ca", "albertalobbyistregistry.ca", "kings-printer.alberta.ca", "open.canada.ca", "search.open.canada.ca", "lobbycanada.gc.ca", "www.calgary.ca", "data.calgary.ca", "www.edmonton.ca", "data.edmonton.ca"]);

/** `ask` is shared by every connection to one process, so they wait in one line for each site. */
export const outsideServer = (ask: Ask) => (): McpServer => {
  const server = new McpServer({ name: "civic-trace-outside", title: "Civic Trace: outside registers", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "find_federal_contracts",
    {
      title: "Federal contracts, all of Canada",
      description: "Asks open.canada.ca for an organisation's federal contracts over $10,000, wherever in Canada it bills from. The records on this computer hold only those billed from Alberta. Amounts are in cents.",
      inputSchema: z.object({ slug: slugField }).strict(),
      annotations: outside,
    },
    ({ slug }, ctx) =>
      tool(async () => {
        const org = known(slug);
        const found = await federalRows(ask, org, CONTRACTS.id, "vendor_name", ["reference_number", "procurement_id", "owner_org", "owner_org_title", "contract_date", "contract_value", "original_value", "solicitation_procedure", "number_of_bids", "reporting_period", "instrument_type"], ctx.mcpReq.signal);
        const contracts = latestFederal(found.kept)
          .map(({ row, cents, amendments }) => ({ reference: row.reference_number, department: english(row.owner_org_title), date: row.contract_date, cents, firstCents: inCents(row.original_value), amendments, competition: row.solicitation_procedure || null, bids: row.number_of_bids || null }))
          .sort((a, b) => b.cents - a.cents);
        return answer({
          organisation: org.name,
          complete: found.complete,
          progress: found.progress,
          contracts: contracts.length,
          cents: sum(contracts),
          byDepartment: byDepartment(contracts),
          largest: contracts.slice(0, 20),
          centsOnThisComputer: org.federal_cents,
          rowsUnderOtherNames: found.leftOut,
          notes: ["centsOnThisComputer is only what was billed from Alberta. If it is higher than cents, this search missed some spellings, so use the higher figure.", "Each contract is counted once, at its latest value. Standing offers are left out: they are price lists.", "competition: OB bids were invited on the government's tendering site, TC bids were invited another way, such as by email, ST bids came from a list of qualified suppliers, AC notice was given that one supplier was about to be picked and nobody else qualified, TN no bids were asked for. Blank means the file doesn't say.", "Rows under other names may be the same firm written another way. Search the page by hand to check."],
          source: { title: "Proactive publication: contracts over $10,000", publisher: "Government of Canada", page: CONTRACTS.page, licence: "Open Government Licence – Canada", readOn: found.readAt },
        });
      }),
  );

  server.registerTool(
    "find_federal_grants",
    {
      title: "Federal grants and contributions",
      description: "Asks open.canada.ca for federal grants and contributions to an organisation. Rows marked as private people are dropped. Amounts are in cents.",
      inputSchema: z.object({ slug: slugField }).strict(),
      annotations: outside,
    },
    ({ slug }, ctx) =>
      tool(async () => {
        const org = known(slug);
        const found = await federalRows(ask, org, GRANTS.id, "recipient_legal_name", ["ref_number", "amendment_number", "amendment_date", "agreement_number", "recipient_type", "owner_org_title", "prog_name_en", "agreement_value", "agreement_start_date", "agreement_end_date"], ctx.mcpReq.signal);
        // An agreement is listed again each time it changes, often under a new reference and sometimes by
        // a department that has since been renamed. Its own number stays the same, when the file gives one.
        const latest = new Map<string, FederalRow>();
        const newer = (a: FederalRow, b: FederalRow) => Number(a.amendment_number || 0) - Number(b.amendment_number || 0) || a.amendment_date.localeCompare(b.amendment_date) || Number(a.agreement_value) - Number(b.agreement_value);
        for (const row of found.kept.filter((r) => r.recipient_type !== "P")) {
          const id = row.agreement_number || row.ref_number;
          const before = latest.get(id);
          if (!before || newer(row, before) > 0) latest.set(id, row);
        }
        const grants = [...latest.values()]
          .flatMap((r) => {
            const cents = inCents(r.agreement_value);
            return cents === null ? [] : [{ reference: r.ref_number, department: english(r.owner_org_title), program: r.prog_name_en || null, start: r.agreement_start_date || null, end: r.agreement_end_date || null, cents, amendments: Number(r.amendment_number || 0) }];
          })
          .sort((a, b) => b.cents - a.cents);
        return answer({
          organisation: org.name,
          complete: found.complete,
          progress: found.progress,
          agreements: grants.length,
          cents: sum(grants),
          byDepartment: byDepartment(grants),
          largest: grants.slice(0, 20),
          rowsUnderOtherNames: found.leftOut,
          notes: ["What was agreed, not what was paid.", "Each agreement is counted once, at the value on its latest amendment. Where the file gives an agreement no number of its own, an amendment to it could be counted again."],
          source: { title: "Proactive disclosure: grants and contributions", publisher: "Government of Canada", page: GRANTS.page, licence: "Open Government Licence – Canada", readOn: found.readAt },
        });
      }),
  );

  const gleif = async (route: string, signal?: AbortSignal) => {
    const { data, readAt } = await ask(new URL(`https://api.gleif.org/api/v1/lei-records${route}`), signal);
    const answer = data as { data?: unknown; meta?: { pagination?: { total?: number } } } | null;
    return { data: answer?.data ?? null, total: answer?.meta?.pagination?.total ?? 0, readAt };
  };
  const readCompanies = (data: unknown) => {
    const read = z.array(company).safeParse(data ?? []);
    if (!read.success) throw new Trouble("GLEIF has changed its answer. The tool needs updating.");
    return read.data.filter(notAPerson);
  };

  server.registerTool(
    "find_company",
    {
      title: "Find a company's registration",
      description: "Asks GLEIF, the worldwide register of legal entity identifiers, for companies that have, or used to have, an organisation's name. Most small Alberta companies aren't in it.",
      inputSchema: z.object({ slug: slugField }).strict(),
      annotations: outside,
    },
    ({ slug }, ctx) =>
      tool(async () => {
        const org = known(slug);
        const { data, total, readAt } = await gleif(`?${new URLSearchParams({ "filter[entity.names]": bareName(org.name), "page[size]": "50" })}`, ctx.mcpReq.signal);
        const same = sameName(org);
        const all = readCompanies(data);
        const matches = all.filter(({ attributes: { entity } }) => [entity.legalName, ...(entity.otherNames ?? [])].some((n) => same(n.name)));
        return answer({
          organisation: org.name,
          city: org.city,
          sameName: matches.slice(0, 10).map(companyFacts),
          underOtherNames: Math.max(total, all.length) - matches.length,
          notes: ["The same name isn't proof of the same company. Compare the province, the city and the registered number.", "Not being here is ordinary: a company needs this number only for some financial dealings.", "replacedBy means it was merged or taken over.", "For parent companies and subsidiaries, pass the lei to get_company_family."],
          source: { title: "Global LEI index", publisher: "GLEIF", page: "https://search.gleif.org/", licence: "CC0", readOn: readAt },
        });
      }),
  );

  server.registerTool(
    "get_company_family",
    {
      title: "A company's parents and subsidiaries",
      description: "Asks GLEIF which company puts this one in its accounts, directly and at the top, and which companies this one puts in its own. That is accounting, not a list of shareholders.",
      inputSchema: z.object({ lei: z.string().trim().toUpperCase().regex(LEI).describe("The 20-character lei from find_company") }).strict(),
      annotations: outside,
    },
    ({ lei }, ctx) =>
      tool(async () => {
        const { data, readAt } = await gleif(`/${lei}`, ctx.mcpReq.signal);
        const [found] = readCompanies(data ? [data] : []);
        if (!found) return "GLEIF has no company under that lei.";
        const parent = async (which: "direct-parent" | "ultimate-parent") => {
          const links = found.relationships?.[which]?.links ?? {};
          if (links["reporting-exception"]) {
            const { data: why } = await gleif(`/${lei}/${which}-reporting-exception`, ctx.mcpReq.signal);
            const reason = (why as { attributes?: { reason?: string } } | null)?.attributes?.reason ?? "";
            return { company: null, why: NO_PARENT[reason] ?? "It gives no parent." };
          }
          if (!links["lei-record"]) return { company: null, why: "Nothing on file." };
          const [above] = readCompanies([(await gleif(`/${lei}/${which}`, ctx.mcpReq.signal)).data].filter(Boolean));
          return above ? { company: companyFacts(above), why: null } : { company: null, why: "Nothing on file." };
        };
        const [directParent, topParent] = [await parent("direct-parent"), await parent("ultimate-parent")];
        const under = readCompanies((await gleif(`/${lei}/direct-children?${new URLSearchParams({ "page[size]": "50" })}`, ctx.mcpReq.signal)).data);
        return answer({
          company: companyFacts(found),
          directParent,
          topParent,
          subsidiaries: under.map((c) => ({ lei: c.attributes.lei, name: c.attributes.entity.legalName.name, jurisdiction: c.attributes.entity.jurisdiction ?? null, status: c.attributes.entity.status ?? null })),
          notes: ["A parent here is the company that puts this one in its accounts. It isn't a list of owners or shareholders.", "Having no parent on file is ordinary, and isn't proof that nobody owns it.", "Subsidiaries are only those with such a number, up to 50.", "The companies report this themselves."],
          source: { title: "Global LEI index", publisher: "GLEIF", page: "https://search.gleif.org/", licence: "CC0", readOn: readAt },
        });
      }),
  );

  server.registerTool(
    "find_old_copies",
    {
      title: "Old copies of an official page",
      description: `Asks the Wayback Machine which copies it holds of one official page or file, so a change can be dated. Works for: ${[...OFFICIAL].join(", ")}.`,
      inputSchema: z.object({ url: z.url().max(500).describe("The full https address of an official page") }).strict(),
      annotations: outside,
    },
    ({ url }, ctx) =>
      tool(async () => {
        const page = new URL(url);
        if (page.protocol !== "https:" || !OFFICIAL.has(page.hostname) || page.username || page.port) return "Only the official sites named in this tool's description can be looked up.";
        const address = new URL("https://web.archive.org/cdx/search/cdx");
        address.search = new URLSearchParams({ url: page.href, output: "json", fl: "timestamp,original,statuscode,digest", filter: "statuscode:200", collapse: "digest", limit: "-40" }).toString();
        const { data, readAt } = await ask(address, ctx.mcpReq.signal);
        const rows = z.array(z.array(z.string())).safeParse(data ?? []);
        if (!rows.success) throw new Trouble("The Wayback Machine has changed its answer. The tool needs updating.");
        const copies = rows.data.slice(1).map(([at, original]) => ({ day: `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6, 8)}`, open: `https://web.archive.org/web/${at}/${original}` }));
        return answer({
          page: page.href,
          copies: copies.reverse(),
          notes: ["Newest first, one for each time the page's content changed, up to 40. A page can change for small reasons, such as a date at the top.", "No copy doesn't mean the page didn't exist. A changed page isn't proof that anyone hid something: open both copies and compare."],
          source: { title: "Wayback Machine", publisher: "Internet Archive", page: "https://web.archive.org/", readOn: readAt },
        });
      }),
  );
  return server;
};
