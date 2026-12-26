import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { charity, charityToShare, searchCharities } from "../lib/charities/queries.ts";
import { ABOUT_RETURNS, HOW_MANY, SAID_SO } from "../lib/charities/words.ts";
import { lookFurther, sameNameOnLists } from "../lib/further/queries.ts";
import { MOST_COMPARED, between } from "../lib/money/between.ts";
import { aboutBodies } from "../lib/money/corporations.ts";
import type { RuleId } from "../lib/money/leads.ts";
import { EVERY_DEPARTMENT } from "../lib/money/leads.ts";
import { nextSteps, pointTo } from "../lib/money/next-steps.ts";
import * as money from "../lib/money/queries.ts";
import { RULES, contextFor, ordinaryFor } from "../lib/money/rules.ts";
import { ELSEWHERE } from "../lib/roles/elsewhere.ts";
import { coverage, findOffices, hasOffices, ministerOn } from "../lib/roles/queries.ts";
import { HOLDING_OFFICE, SAME_NAME } from "../lib/roles/rules.ts";
import { albertaDay } from "../lib/today.ts";
import { LIMITS, answer, tool } from "./shared.ts";

/**
 * The records on this computer, for an AI model to read. It uses the same functions as the pages
 * and the API, so the same rules hold, and it never opens a connection to anywhere.
 */
const NOTICE = "From Alberta's and Canada's own published files. A pattern is a question for a department, never proof that anyone did wrong.";
const CENTS = "Amounts are in cents.";
const NOT_HERE = "The records aren't on this computer yet. In the civic folder, run: npm run data";

const INSTRUCTIONS = `Alberta's public money, from the governments' own files, on this computer. Read only: nothing here sends, files or contacts anything.

How to work:
- Start with search_organisations, then get_organisation. Or start with list_questions, then get_question.
- ${CENTS} "grants", "paid" (what departments paid a supplier) and "sole" (contracts without competition) overlap: never add paid and sole together.
- Charities also report their own income and gifts: search_charities, then get_charity. Those figures overlap with the province's grants, so never add them together.
- When the records run out, use where_to_look: it lists the outside registers, courts and lists a person can open, and what each can and can't show.
- Every question comes with ordinary reasons and next steps. Give both, and say what would clear the department as plainly as what wouldn't.
- Cite the source and the day it was read. If something isn't in the records, say so. Never fill a gap with a guess.

${LIMITS}`;

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const short = (what: string) => z.string().trim().min(2).max(120).describe(what);

export function recordsServer(): McpServer {
  const server = new McpServer({ name: "civic-trace-records", title: "Civic Trace: Alberta's public money", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  const needsData = (found: () => unknown) => tool(() => (money.isBuilt() ? answer({ notice: NOTICE, readOn: money.downloadedOn(), data: found() ?? "Nothing on record under that id. Search first." }) : NOT_HERE));
  /** Answers that name a person carry their own notice. The line about patterns belongs to the money, and must never sit beside a name. */
  const needsOffices = (ready: () => boolean, found: () => unknown) => tool(() => (ready() ? answer({ notice: `${HOLDING_OFFICE} ${SAME_NAME}`, data: found() }) : NOT_HERE));

  server.registerTool(
    "search_organisations",
    { title: "Find an organisation", description: `Organisations that got Alberta grants, supplier payments or federal contracts, by words in their name. ${CENTS}`, inputSchema: z.object({ name: short("Words from the organisation's name") }).strict(), annotations: readOnly },
    ({ name }) => needsData(() => money.searchOrganisations(name, 20)),
  );
  server.registerTool(
    "get_organisation",
    {
      title: "One organisation's public money",
      description: `Totals, then the largest grants and federal contracts billed from Alberta, the newest contracts without competition, supplier payments, spellings joined together, look-alike names that may be the same, its lines on the non-profit list, the charity register and the federal company register, and questions. A federal line joined byName isn't proof of the same body; page is the official page a person can open. onRecord says how many of each there are when a list stops short. ${CENTS}`,
      inputSchema: z.object({ slug: short("The slug from search_organisations") }).strict(),
      annotations: readOnly,
    },
    ({ slug }) =>
      needsData(() => {
        const found = money.organisation(slug);
        if (!found) return null;
        const { person_named: _, maybe_person: __, id: ___, ...shown } = found;
        return { ...shown, spellings: shown.spellings.slice(0, 20), contracts: shown.contracts.slice(0, 30), grants: shown.grants.slice(0, 20), federal: shown.federal.slice(0, 20), ...(shown.corporations.length > 0 ? { aboutCorporations: aboutBodies(shown.corporations) } : {}), aboutQuestions: "leads are questions. An empty list doesn't mean there are none: one about a small firm that may be a single person's own is listed without its name, in list_questions." };
      }),
  );
  server.registerTool(
    "compare_organisations",
    {
      title: "What two or more organisations share in the records",
      description: `For every pair among 2 to ${MOST_COMPARED} organisations: gifts one gave the other, a federal register line they share, contracts without competition that started the same day, small grant programs they share, and a department that paid both. "others" is how many more organisations share the same thing: the more there are, the less it says. "but" is the ordinary reason, and always goes with it. An empty list means nothing in these files, not that there is no tie.`,
      inputSchema: z.object({ slugs: z.array(short("A slug from search_organisations")).min(2).max(MOST_COMPARED) }).strict(),
      annotations: readOnly,
    },
    ({ slugs }) => needsData(() => between(slugs)),
  );
  server.registerTool(
    "search_charities",
    {
      title: "Find a charity or non-profit",
      description: `Registered charities in Alberta, and bodies on Alberta's own non-profit list, by words in their name or a charity number, whether or not the province paid them. ${CENTS}`,
      inputSchema: z.object({ name: short("Words from the name, or a charity number such as 123456789RR0001") }).strict(),
      annotations: readOnly,
    },
    ({ name }) => needsData(() => ({ charities: searchCharities(name), nonprofits: money.searchNonprofits(name), howMany: HOW_MANY, aboutReturns: ABOUT_RETURNS, aboutNonprofits: "Alberta's list shows how each stands today, and nothing about money. slug: it is also in the payment records." })),
  );
  server.registerTool(
    "get_charity",
    {
      title: "One charity's money, and who it gave to and got from",
      description: `What a charity told the Canada Revenue Agency each year: income by source, spending by purpose, what it owns, its largest gifts to and from other charities, and corporations: bodies on the federal company register with its business number, each the charity itself, a larger body it is part of, or one it merged with. ${SAID_SO} ${CENTS}`,
      inputSchema: z.object({ number: short("The charity number (bn) from search_charities, get_organisation or another charity's gifts") }).strict(),
      annotations: readOnly,
    },
    ({ number }) => needsData(() => charityToShare(number)),
  );
  server.registerTool(
    "check_official_lists",
    {
      title: "Canada's sanctions and terrorist lists",
      description: "Looks an organisation's name up in Canada's own sanctions regulations and terrorist list, kept on this computer. Looked up by organisation only: the people on them were left out, so finding no entry says nothing about a person. Works for any organisation, such as a parent company found elsewhere.",
      inputSchema: z.object({ name: short("The organisation's full name") }).strict(),
      annotations: readOnly,
    },
    ({ name }) =>
      needsData(() => {
        const found = sameNameOnLists(name);
        if (!found) return { problem: "That name has no letters or numbers in it, so it wasn't checked. Nothing was found out either way." };
        if (found.read.lists === 0) return { problem: "The lists aren't on this computer, so nothing was checked. Nothing was found out either way. Run npm run data to download them." };
        return { asked: name, ...found, notes: ["sameName: every word agrees. sameButForTheEnding: one of the two leaves off an ending such as Ltd., so they may be two bodies.", "A name in another alphabet is found only if the list prints it that way too, so also try its name in English letters, and in other spellings.", ...(found.notChecked.length ? ["The lists in notChecked aren't on this computer. Nothing was found out about them either way."] : [])] };
      }),
  );
  server.registerTool(
    "where_to_look",
    {
      title: "Where to look next for one organisation",
      description: "Pages for a person to open: company registers, offshore leaks, barred suppliers, courts, news and debates, lobbying and donations, its website. Each says what it answers, what its answer doesn't mean, and what it costs. Nothing is opened or sent by this tool.",
      inputSchema: z.object({ slug: short("The slug from search_organisations").optional(), charity: short("Or a charity number (bn)").optional() }).strict(),
      annotations: readOnly,
    },
    ({ slug, charity: number }) =>
      needsData(() => {
        if (slug && number) return { problem: "Give either slug or charity, and not both: they may be two different bodies." };
        const [org, listed] = [slug ? money.organisation(slug) : null, number ? charity(number) : null];
        if ((slug && !org) || (number && !listed)) return null;
        const about = lookFurther(org, listed);
        return { name: about.name, website: about.site, ...(about.heldBack ? { note: "The name may be a person's, so it isn't filled into any search." } : {}), ...(about.federal.length > 0 ? { onTheFederalRegister: { bodies: about.federal.map(({ number, name, says, byName, page }) => ({ number, name, says, byName, page })), ...aboutBodies(about.federal) } } : {}), places: about.places };
      }),
  );
  server.registerTool(
    "get_supplier_payments",
    {
      title: "Who a department paid",
      description: `What Alberta departments paid suppliers in a fiscal year (2024 means April 2024 to March 2025). Grants aren't in it. ${CENTS}`,
      inputSchema: z.object({ year: z.number().int().min(2000).max(2100).optional().describe("First year of the fiscal year. Left out: the last finished one"), department: short("A department's exact name, from this tool's own list").optional() }).strict(),
      annotations: readOnly,
    },
    ({ year, department }) =>
      needsData(() => {
        const years = money.paidYears();
        if (years.length === 0) return { problem: "No supplier payments are on this computer. The payment files may not have downloaded: run npm run data to try them again." };
        const which = year ?? years[1] ?? years[0];
        const departments = money.paidByDepartment(which);
        if (!years.includes(which) || (department && !departments.some((d) => d.buyer === department))) return { problem: "No payments on record for that year and department.", years, departments: departments.map((d) => d.buyer) };
        return { year: which, soFar: which === years[0], cents: money.paidParts(which, department), departments: department ? undefined : departments, suppliers: money.topSuppliers({ year: which, buyer: department, limit: 25 }).map(({ person_named: _, ...supplier }) => supplier) };
      }),
  );
  server.registerTool(
    "list_questions",
    {
      title: "Patterns worth asking about",
      description: "Questions raised by fixed, published tests over the contract list. Each is a question, not a finding.",
      inputSchema: z.object({ rule: z.enum(Object.keys(RULES) as [RuleId, ...RuleId[]]).optional(), department: short("A department's exact name").optional(), from: z.number().int().min(0).default(0).describe("Skip this many, to see the next page") }).strict(),
      annotations: readOnly,
    },
    ({ rule, department, from }) =>
      needsData(() => {
        const all = money.leads({ rule, buyer: department });
        return { total: all.length, from, questions: all.slice(from, from + 20).map((l) => ({ id: l.id, rule: l.rule, question: l.question, department: l.buyer, supplier: l.vendor, years: l.years, cents: l.cents })), rules: Object.fromEntries(Object.entries(RULES).map(([id, r]) => [id, r.name])), departments: money.buyers() };
      }),
  );
  server.registerTool(
    "get_question",
    {
      title: "One question, with its rows, ordinary reasons and next steps",
      description: `The contract rows behind a question, the exact test, the ordinary reasons it happens, and what to try next, including when a department won't answer. ${CENTS}`,
      inputSchema: z.object({ id: short("The id from list_questions") }).strict(),
      annotations: readOnly,
    },
    ({ id }) =>
      needsData(() => {
        const found = money.lead(id);
        if (!found) return null;
        const about = found.buyer === EVERY_DEPARTMENT ? ("everyone" as const) : found.vendor ? ("vendor" as const) : ("department" as const);
        const steps = nextSteps({ rule: found.rule, buyer: found.buyer, vendor: found.vendor, ...pointTo(found.rule === "under-the-line" ? [] : found.contracts), years: found.years, about, hidden: about === "vendor" && found.vendorSlug === null, federal: found.federal });
        const { contractIds: _, contracts, ...shown } = found;
        return { ...shown, contracts: contracts.slice(0, 40).map(({ id: _id, ...c }) => c), contractsInAll: contracts.length, test: RULES[found.rule], ordinaryReasons: [contextFor(found.rule, contracts), ...ordinaryFor(found.rule, contracts)].filter(Boolean), nextSteps: steps };
      }),
  );
  server.registerTool(
    "find_public_office",
    {
      title: "Public offices a person holds or held",
      description: `Looks a first and last name up in lists of Alberta office holders: the Assembly's and the province's own, and Represent, where a non-profit copies who sits in Parliament and on councils. ${HOLDING_OFFICE} "No public office in our records" says nothing about the person. This is the only tool that takes a person's name, and it covers public offices only.`,
      inputSchema: z.object({ firstName: z.string().trim().min(1).max(60), lastName: short("Surname") }).strict(),
      annotations: readOnly,
    },
    ({ firstName, lastName }) =>
      needsOffices(hasOffices, () => {
        const { covers, leavesOut } = coverage();
        return { ...findOffices(`${firstName} ${lastName}`), covers, leavesOut, searchByHand: "Other official lists, for a person to search by hand, are in list_sources." };
      }),
  );
  server.registerTool(
    "who_was_minister",
    {
      title: "The minister responsible on a day",
      description: `Cabinet posts whose title matches a department on a day since April 2014. title "similar" means check before naming anyone. A minister answers for a department. That doesn't mean they chose a supplier or saw a contract. ${HOLDING_OFFICE}`,
      inputSchema: z.object({ department: short("Department or subject, such as Infrastructure"), day: z.iso.date().describe("YYYY-MM-DD") }).strict(),
      annotations: readOnly,
    },
    ({ department, day }) => needsOffices(() => coverage().cabinet, () => ministerOn(department, day)),
  );
  server.registerTool(
    "list_sources",
    { title: "Where the records come from", description: "Every file behind the answers, its publisher, licence, what it leaves out and when it was read, and the official registers a person has to search by hand.", inputSchema: z.object({}).strict(), annotations: readOnly },
    () => needsData(() => ({ files: money.sources().map((s) => ({ title: s.title, publisher: s.publisher, page: s.page, licence: s.licence, covers: s.covers, leavesOut: s.leavesOut, readOn: s.fetched ? albertaDay(new Date(s.fetched.fetchedAt)) : null })), searchByHand: ELSEWHERE })),
  );

  server.registerPrompt(
    "follow_the_money",
    { title: "Follow the money", description: "A careful look at one organisation or department, from the records to a fair write-up", argsSchema: z.object({ about: z.string().max(120).describe("An organisation or a department") }) },
    ({ about }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Follow the public money for this organisation or department: ${about}

1. Find it in the records. If several names could be it, show them and ask me which one.
2. Say how much public money it got, from whom, in which years, and how much went without competition. Don't add overlapping figures. If it is a charity, say what it reported from governments and who it passed money on to.
3. If the outside tools are on, look for federal contracts and grants, the company it belongs to, offshore companies with its name, court decisions and news releases. Say which matched on name alone. A missing parent company isn't proof that nobody owns it.
4. List any questions the records raise. For each: the rows, the ordinary reasons, and what would clear it.
5. For anything that stops the trail, give the next record to ask for and who holds it, and the places in where_to_look that could answer it.
6. Finish with three lists: what the records show, what they don't show, and what to do next. Cite each fact with its source and the day it was read.

Write about organisations and offices. Don't look into anyone's private life, and don't say or hint that anyone broke the law.`,
          },
        },
      ],
    }),
  );
  return server;
}
