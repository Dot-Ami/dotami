import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { charity } from "../lib/charities/queries.ts";
import { cents } from "../lib/money/csv.ts";
import { nameParts } from "../lib/money/names.ts";
import { isBuilt, namesakes, organisation, readsAsPerson, type Organisation } from "../lib/money/queries.ts";
import { saysOrganisation } from "../lib/money/recipient-kind.ts";
import { namesOfficeHolder } from "../lib/roles/queries.ts";
import { latestFederal } from "../pipeline/build.ts";
import { Missing, type Ask } from "./polite.ts";
import { LIMITS, Trouble, answer, tool } from "./shared.ts";

/**
 * Public registers beyond this computer, asked about organisations only. No tool here takes a
 * person's name. What goes out is the name of an organisation already in our records, a company
 * number those answers led to, or the address of an official page as it was given. A firm whose name
 * looks like a person's first and last name isn't looked up, whatever its size, though the test can
 * miss one. What comes back is cut to the fields named here
 * before a model sees it, and a name that may be a person's is left out.
 */
const INSTRUCTIONS = `Public registers on other sites, about organisations in this computer's records: federal contracts and grants, company registration and parent companies, offshore companies in leaked papers, court decisions, Alberta's news releases, and old copies of official pages and charities' home pages. Read only.

- Find the organisation with the civic-trace-records tools first, and pass its slug.
- Each call sends that organisation's name, or the address asked about, to the site named in the tool. Nothing else goes.
- Give a total only when complete is true. When callAgain is true, call the tool again with the same slug to read on.
- The sites ask for pauses, up to 20 seconds between requests, so a call can take a while. Don't run several at once.
- These tools match on name alone. That isn't proof of the same organisation. Compare the city, province and registered number where the answer gives them, and say what matched and what couldn't be checked.
- "Nothing found" and "no parent on file" mean only that. Say so, and never read them as hiding something, or as clearing anyone.
- An offshore company or a court case isn't a sign of wrongdoing. Pass on each answer's notes with it.

${LIMITS}`;

const outside = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;
const slugField = z.string().trim().min(2).max(120).describe("The organisation's slug from search_organisations");
const FAILED = "The tool failed. Nothing was found out either way. Try once more, and if it keeps failing, close Claude and open it again.";

const CONTRACTS = { id: "fac950c0-00d5-4ec1-a4d3-9cbebf98a305", page: "https://search.open.canada.ca/contracts/" };
const GRANTS = { id: "1d15a62f-5656-49ad-8c88-f40ce689d831", page: "https://search.open.canada.ca/grants/" };
const REGISTER = "https://search.gleif.org/";

function known(slug: string, byHand: string): Organisation {
  if (!isBuilt()) throw new Trouble("The records aren't on this computer yet. In the civic folder, run: npm run data");
  const org = organisation(slug);
  if (!org) throw new Trouble("No organisation in our records has that slug. Use search_organisations first.");
  if (org.maybe_person) throw new Trouble(`This firm's name may hold a person's name, so it isn't sent to other sites. A person can look it up by hand: ${byHand}`);
  return org;
}

const formOf = (name: string) => [...new Set(nameParts(name).legal)].sort().join(" ");
/** A note in brackets that puts the name somewhere else: "Pretend Services (Ontario)", "Pretend Services (BC) Ltd." */
const ELSEWHERE_IN_CANADA = /\([^()]*\b(?:british columbia|b\.?c|saskatchewan|manitoba|ontario|qu[eé]bec|new brunswick|nova scotia|prince edward island|newfoundland|labrador|yukon|northwest territories|nunavut|atlantic|u\.?s\.?a?)\b[^()]*\)[\s,]*(?:(?:ltd|limited|lt[eé]e|inc|incorporated|corp|corporation|company|co|llp|llc|ulc|lp)\.?[\s,]*)*$/i;

/**
 * A name's key with the words inside its brackets, and without them. The same name is written in
 * capitals in one file and not in another, so neither may depend on capitals. "(Canada)" is part of a
 * company's name. Any other short bracket may be left out by one of the two: "Pretend Daycare (PDC) Ltd."
 */
function shape(name: string) {
  const plain = name.replace(/\(\s*(?:canada|cda)\s*\)/gi, " Canada ").toUpperCase();
  const [open, bare] = [nameParts(plain.replace(/\(([^()]*)\)(?=[\s.,;]*[^\s.,;])/g, " $1 ")).key, nameParts(plain).key];
  return { open, bare, bracket: open !== bare };
}

/**
 * Which rows are this organisation's. A federal name often holds both languages, "Name|Nom" or
 * "Name / Nom", and either half will do, but " / " can also join two firms: "both" says so. When our
 * records keep two organisations apart by their legal ending alone, a row must have the right one.
 */
function matcher(org: Organisation, others: { name: string }[]) {
  const ours = [org.name, ...org.spellings.map((s) => s.name)];
  const [shapes, forms, places] = [ours.map(shape), new Set(ours.map(formOf)), ours.some((n) => ELSEWHERE_IN_CANADA.test(n))];
  const [open, bare, noBracket] = [new Set(shapes.map((s) => s.open)), new Set(shapes.map((s) => s.bare)), new Set(shapes.filter((s) => !s.bracket).map((s) => s.bare))];
  const named = (name: string) => {
    const s = shape(name);
    return open.has(s.open) || (s.bracket ? noBracket : bare).has(s.bare); // "(East)" is never "(West)"
  };
  const is = (name: string) => named(name) && (others.length === 0 || forms.has(formOf(name))) && (places || !ELSEWHERE_IN_CANADA.test(name));
  const match = (name: string): "ours" | "both" | "no" => {
    if (is(name)) return "ours";
    if (name.split(/\s*\|\s*/).some(is)) return "ours";
    return name.split(/\s+\/\s+/).some(is) ? "both" : "no";
  };
  /** The name as the site has it when it is wholly ours, or else our own name: what a site adds in brackets or after a "|" can be a person's. */
  const shownAs = (name: string) => (open.has(shape(name).open) ? name : org.name);
  return { match, shownAs };
}
/** Said when our own records keep two organisations with one name apart. */
const sharing = (others: { name: string }[]) => (others.length ? { otherOrganisationsWithThisName: others.map((o) => o.name) } : {});

/** The part of a name to look up elsewhere: "Pretend Care (Red Deer) Ltd." and "Pretend Care o/a Little Pretenders" are both asked for as "Pretend Care". */
export function lookedUpAs(name: string): string {
  const first = name.split(/\s+(?:o\/a|d\/?b\/?a|(?:operating|trading|doing business|carrying on business) as|trade name of)\s+|\s+\/\s+/i)[0];
  const plain = bareName(first.replace(/\(\s*canada\s*\)/gi, " Canada ").replace(/\([^()]*\)/g, " "));
  return /[\p{L}\d]{2}/u.test(plain) ? plain : bareName(name);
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
 * drops single letters, so "S I Systems" would bring back every company called "systems": a spelling
 * that leaves one word is asked for only when there is no other. Whatever isn't asked for is said.
 */
function spellings(org: Organisation, byHand: string): { phrase: string; asked: string[]; notAsked: string[] } {
  const all = [...new Map([org.name, ...org.spellings.map((s) => s.name)].map((name) => [bareName(name).toLowerCase(), bareName(name.replace(/['’](?=s\b)/gi, ""))])).entries()].map(([sent, plain]) => ({ sent, plain }));
  const wordsLeft = ({ plain }: { plain: string }) => plain.split(/\s+/).filter((w) => /[\p{L}\d]{2}|\p{L}\.\p{L}/u.test(w)).length;
  const lone = ({ plain }: { plain: string }) => /(?:^|\s)\p{L}\.?(?=\s|$)/u.test(plain);
  const good = all.filter((n) => wordsLeft(n) > 0 && (!lone(n) || wordsLeft(n) > 1));
  const asked = (good.length ? good : all.filter((n) => wordsLeft(n) > 0)).slice(0, 12).map((n) => n.sent);
  if (asked.length === 0) throw new Trouble(`The site's search ignores single letters, and this name has nothing else, so a program can't look it up. A person can: ${byHand}`);
  return { phrase: asked.map((name) => `'${name}'`).join(" | "), asked, notAsked: all.map((n) => n.sent).filter((n) => !asked.includes(n)) };
}

const DATASTORE = "https://open.canada.ca/data/api/3/action/datastore_search";
/** The site gives this many rows at most, whatever is asked for. */
const PAGE = 1000;
/** With a 20-second pause a request, about three pages fit before a program such as Claude stops waiting. */
const LONG_ENOUGH = 25_000;
const rowsAnswer = z.object({ success: z.literal(true), result: z.object({ total: z.number(), records: z.array(z.record(z.string(), z.union([z.string(), z.number()]).nullable())) }) });
type FederalRow = Record<string, string>;

/** An answer that isn't in the form this tool knows says nothing, so it isn't kept, and never reads as "none". */
function unreadable(ask: Ask, site: string, address: URL, form?: Record<string, string>): Trouble {
  ask.forget?.(address, form);
  return new Trouble(`${site} has changed its answer. Nothing was found out either way, and the tool needs updating.`);
}

/**
 * Rows of one federal table whose `column` names this organisation. A long answer is read over
 * several calls: pages already read are kept by `ask`, so each call picks up where the last stopped.
 */
async function federalRows(ask: Ask, org: Organisation, table: { id: string; page: string }, column: string, fields: string[], signal?: AbortSignal) {
  const started = Date.now();
  const names = spellings(org, table.page);
  const found = new Map<string, FederalRow>(); // by the site's own row number, in case two pages overlap
  let [total, readAt, offset, ranDry] = [0, "", 0, false];
  while (offset === 0 || (offset < total && !ranDry && Date.now() - started < LONG_ENOUGH)) {
    const address = new URL(DATASTORE);
    address.search = new URLSearchParams({ resource_id: table.id, q: JSON.stringify({ [column]: names.phrase }), plain: "false", fields: ["_id", column, ...fields].join(","), limit: String(PAGE), offset: String(offset) }).toString();
    const page = await ask(address, signal);
    const read = rowsAnswer.safeParse(page.data);
    if (!read.success) throw unreadable(ask, "Canada's open data site", address);
    const { records } = read.data.result;
    total = read.data.result.total;
    readAt ||= page.readAt;
    for (const r of records) found.set(String(r._id), Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")])));
    offset += records.length;
    ranDry = records.length === 0;
    if (total === 0) break;
  }
  const others = namesakes(org.slug);
  const { match } = matcher(org, others);
  // In the file's own order, so two changes in one quarter always give the same answer.
  const rows = [...found.values()].sort((a, b) => Number(a._id) - Number(b._id)).map((row) => ({ row, match: match(row[column]) }));
  const kept = rows.filter((r) => r.match !== "no");
  const missing = Math.max(0, total - found.size);
  const callAgain = offset < total && !ranDry;
  // The site has no fixed order, so a few rows can fall between two pages. More than that isn't a total.
  const complete = !callAgain && missing <= Math.max(5, total * 0.01);
  const progress = callAgain
    ? `NOT COMPLETE: ${missing} of ${total} rows are still to be read, so don't give these totals. Call this again with the same slug to read on.`
    : !complete
      ? `NOT COMPLETE: the site gave only ${found.size} of ${total} rows, and asking again won't help. Don't give these totals. A person can check the page by hand.`
      : missing === 0
        ? "Every row under the names in searchedFor was read."
        : `Every page was read, but the site skipped ${missing} of ${total} rows between pages, so totals may be low.`;
  return {
    kept: kept.map((r) => r.row),
    joint: new Set(kept.filter((r) => r.match === "both").map((r) => r.row._id)),
    readAt,
    state: { complete, callAgain, progress, searchedFor: names.asked, ...(names.notAsked.length ? { notSearchedFor: names.notAsked.slice(0, 20) } : {}) },
    // Names we can't match stay behind: one of them could be a person's.
    matching: { rowsUnderOtherNames: rows.length - kept.length, ...sharing(others) },
  };
}
const BY_NAME = "Matched by name only. A different organisation with the same name elsewhere in Canada may be in here.";
const JOINT = "andAnotherName counts what was recorded under two names, such as a joint venture or the same name in French. It is already in the total.";
const MISSED = "Rows under other names, and spellings in notSearchedFor, may be the same organisation written another way. A person can search the page by hand to check.";

const english = (text: string) => text.split("|")[0].trim();
const sum = (rows: { cents: number }[]) => rows.reduce((total, r) => total + r.cents, 0);
const totalOf = (rows: { cents: number }[]) => ({ count: rows.length, cents: sum(rows) });

/** What a file writes when an agreement has no number. */
const NO_NUMBER = /^(?:n\/?a|none|nil|null|unknown|tbd|[-–.0\s]*)$/i;
/**
 * An agreement is listed again each time it changes, often under a new reference, and sometimes by a
 * department that has since been renamed. Its own number stays the same when the file gives one, but
 * two agreements can share a number, even in one department, so more than the number must agree.
 */
function agreementsIn(rows: FederalRow[]): FederalRow[][] {
  const byNumber = new Map<string, FederalRow[][]>();
  const change = (row: FederalRow) => Number(row.amendment_number) || 0;
  /** How surely two rows under one number are one agreement. 0: they aren't, or nothing says so. */
  const agree = (a: FederalRow, b: FederalRow): number => {
    const [department, start, program] = [english(a.owner_org_title) === english(b.owner_org_title), ...["agreement_start_date", "prog_name_en"].map((k) => a[k] !== "" && a[k] === b[k])];
    if ((department || start) && a.ref_number === b.ref_number) return 4;
    // Two first entries are two agreements, unless the rest says one was entered twice, or again under a department's new name.
    if (change(a) === 0 && change(b) === 0) return start && program ? 2 + Number(department) : 0;
    return department ? 1 + Number(start) + Number(program) : start && program ? 1 : 0; // the federal year starts on one day for everyone, so a shared start says little
  };
  // First entries go first, then each change joins the one it fits best. When it fits several equally
  // well it covers them all: one real agreement was entered in two parts, then changed to their sum.
  for (const row of [...rows].sort((a, b) => change(a) - change(b))) {
    const number = row.agreement_number.trim();
    const id = NO_NUMBER.test(number) ? `reference ${row.ref_number}` : `number ${number.toUpperCase()}`;
    const groups = byNumber.get(id) ?? [];
    const fits = groups.map((group) => Math.max(...group.map((other) => agree(other, row))));
    const best = Math.max(1, ...fits); // 1 is the least that counts as a fit
    byNumber.set(id, [...groups.filter((_, i) => fits[i] !== best), [...groups.filter((_, i) => fits[i] === best).flat(), row]]);
  }
  return [...byNumber.values()].flat();
}

function byDepartment(rows: { department: string; cents: number }[]) {
  const totals = new Map<string, { department: string; count: number; cents: number }>();
  for (const r of rows) {
    const t = totals.get(r.department) ?? { department: r.department, count: 0, cents: 0 };
    totals.set(r.department, { ...t, count: t.count + 1, cents: t.cents + r.cents });
  }
  return [...totals.values()].sort((a, b) => b.cents - a.cents);
}

/** Pages of 100 read when looking for a company, with two seconds between them. */
const GLEIF_PAGES = 5;
const LEI = /^[0-9A-Z]{18}[0-9]{2}$/;
const place = z.object({ city: z.string().nullish(), region: z.string().nullish(), country: z.string().nullish() }).nullish();
const link = z.object({ links: z.record(z.string(), z.string()).optional() }).optional();
const company = z.object({
  attributes: z.object({
    lei: z.string(),
    entity: z.object({ legalName: z.object({ name: z.string() }), otherNames: z.array(z.object({ name: z.string(), type: z.string().nullish() })).nullish(), successorEntities: z.array(z.object({ lei: z.string().nullish(), name: z.string().nullish() })).nullish(), headquartersAddress: place, jurisdiction: z.string().nullish(), category: z.string().nullish(), status: z.string().nullish(), registeredAs: z.string().nullish(), registeredAt: z.object({ id: z.string().nullish() }).nullish(), creationDate: z.string().nullish() }),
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

/** GLEIF's codes for the two registries most Alberta suppliers are in. A number means nothing without its registry. */
const REGISTRIES: Record<string, string> = { RA000072: "Corporations Canada", RA000073: "Alberta's corporate registry" };

const OTHER_NAME: Record<string, string> = { PREVIOUS_LEGAL_NAME: "former legal name", TRADING_OR_OPERATING_NAME: "trading name", ALTERNATIVE_LANGUAGE_LEGAL_NAME: "legal name in another language" };

const companyFacts = ({ attributes: { lei, entity, registration } }: Company) => ({
  lei,
  name: entity.legalName.name,
  otherNames: (entity.otherNames ?? []).slice(0, 10).map((o) => ({ name: o.name, is: OTHER_NAME[o.type ?? ""] ?? "another name" })),
  jurisdiction: entity.jurisdiction ?? null,
  registeredAs: entity.registeredAs ?? null,
  registeredWith: entity.registeredAt?.id ? (REGISTRIES[entity.registeredAt.id] ?? `another registry (${entity.registeredAt.id})`) : null,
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
/** What is shown for a company whose name may be its owner's or a family's: a link for a person to follow, and nothing else. */
const nameless = (c: Company) => ({ name: "A company whose name may be a person's (not shown)", page: `https://search.gleif.org/#/record/${c.attributes.lei}` });

/** Official pages an old copy may be looked up for: the publishers in our own source list. Sites that are only a search page are left out, because the address would hold what was searched for. */
const OFFICIAL = new Set(["www.alberta.ca", "open.alberta.ca", "purchasing.alberta.ca", "www.assembly.ab.ca", "www.oag.ab.ca", "www.ethicscommissioner.ab.ca", "www.elections.ab.ca", "kings-printer.alberta.ca", "open.canada.ca", "www.calgary.ca", "data.calgary.ca", "www.edmonton.ca", "data.edmonton.ca"]);
/** The only parts allowed after a "?": they pick a page by number. */
const PAGE_NUMBERS: Record<string, RegExp> = { mid: /^\d{1,6}$/, legl: /^\d{1,3}$/, from: /^mla_home$/, id: /^\d{1,9}$/, page: /^\d{1,5}$/, year: /^\d{4}$/ };

/** Why this address may not be sent, or null. What a person types into an address can be anything, a name included. */
function whyNot(page: URL): string | null {
  if (page.protocol !== "https:" || !OFFICIAL.has(page.hostname) || page.username || page.password || page.port) return "Only the official sites named in this tool's description can be looked up.";
  if (page.hash || [...page.searchParams].some(([key, value]) => !(Object.hasOwn(PAGE_NUMBERS, key) && PAGE_NUMBERS[key].test(value)))) return "Only a page's own address can be looked up. Leave out any search words and anything after a #.";
  let words: string;
  try {
    words = decodeURIComponent(page.pathname);
  } catch {
    return "That address can't be read.";
  }
  if (/\/search(?:\/|$)/i.test(words)) return "Only a page's own address can be looked up, not a search.";
  if (words.includes("*")) return "One page at a time: an address with a * in it asks for many.";
  const plain = words.replace(/[^\p{L}'’]+/gu, " ");
  const apart = plain.replace(/(?<=\p{Ll})(?<!Ma?c)(?=\p{Lu})/gu, " "); // "WilhelminaFictionworth"
  if (namesOfficeHolder(plain) || namesOfficeHolder(apart)) return "That address holds the name of someone in office, so it isn't sent to another site. A person can look it up by hand: https://web.archive.org/";
  return null;
}
const OFFSHORE = "https://offshoreleaks.icij.org/";
const OFFSHORE_COMPANY = `${OFFSHORE}schema/oldb/entity`;
const OFFSHORE_ROWS = 25;
/** The database's own words, shown with every answer from it. */
const ICIJ_SAYS = "There are legitimate uses for offshore companies and trusts. The inclusion of a person or entity in the ICIJ Offshore Leaks Database is not intended to suggest or imply that they have engaged in illegal or improper conduct. Many people and entities have the same or similar names. We suggest you confirm the identities of any individuals or entities included in the database based on addresses or other identifiable information.";

const CANLII = "https://www.canlii.org/en/ab/";
/** Courts and tribunals where the parties are mostly companies and governments. Those that hear from workers, patients, refugees or prisoners aren't asked. */
const COURTS: Record<string, string> = { SCC: "Supreme Court of Canada", FCA: "Federal Court of Appeal", FC: "Federal Court", TCC: "Tax Court of Canada", CITT: "Canadian International Trade Tribunal", CT: "Competition Tribunal" };
const DECISIONS = 50;
/** "City of Calgary", and the way the courts write it: "Calgary (City)". */
const OF_PLACE = /^(?:the )?(?:city|town|village|county|municipal district|regional municipality) of (.+)$/i;
const placeFirst = (side: string) => side.replace(/^(.+?) \((city|town|village|county|municipal district|regional municipality)(?: of)?\)$/i, "$2 of $1");
/** Every word a government can be named with in a case. A side made of these alone is a government, and one more word could be somebody. */
const OFFICE_WORDS = new Set(
  `THE OF AND FOR IN RIGHT CANADA ALBERTA QUEBEC ONTARIO MANITOBA SASKATCHEWAN BRITISH COLUMBIA PROVINCE GOVERNMENT ATTORNEY GENERAL SOLICITOR MINISTER DEPARTMENT DEPUTY COMMISSIONER COMMISSION AGENCY BOARD TRIBUNAL GOVERNOR COUNCIL MNR
  NATIONAL REVENUE CUSTOMS EXCISE BORDER SERVICES CITIZENSHIP IMMIGRATION REFUGEES PUBLIC SAFETY EMERGENCY PREPAREDNESS JUSTICE FINANCE HEALTH ENVIRONMENT CLIMATE CHANGE FISHERIES OCEANS COAST GUARD TRANSPORT LABOUR EMPLOYMENT SOCIAL DEVELOPMENT
  AGRICULTURE FOOD INSPECTION PROCUREMENT WORKS DEFENCE FOREIGN AFFAIRS TRADE INDIAN INDIGENOUS NORTHERN NATURAL RESOURCES ENERGY INDUSTRY INNOVATION SCIENCE ECONOMIC COMPETITION INFORMATION PRIVACY TREASURY PRIME INTERNATIONAL COOPERATION CO OPERATION HERITAGE PROSECUTION PROSECUTIONS SERVICE DIRECTOR`.split(/\s+/),
);
const CROWN = /\b(?:his|her) majesty(?:,? the (?:king|queen))?\b|\bthe (?:king|queen)\b/gi;
function isGovernment(side: string): boolean {
  if (/^r\.?$/i.test(side)) return true;
  const words = side.replace(CROWN, " the ").replace(/\bm\.n\.r\b\.?/gi, "MNR").toUpperCase().split(/[^\p{L}]+/u).filter(Boolean);
  // One office word alone, "Justice" or "Guard", is also a surname. "The King" is down to "the" by here.
  return words.length > 0 && words.every((w) => OFFICE_WORDS.has(w)) && (words.length > 1 || ALONE.has(words[0]));
}
const ALONE = new Set("THE CANADA ALBERTA QUEBEC ONTARIO MANITOBA SASKATCHEWAN MNR".split(" "));
/** Words that make a name an organisation's, and are surnames too: "Mary Church", "Bank". In a short name with no legal ending they prove nothing. */
const ALSO_SURNAMES = new Set("CHURCH TEMPLE BANK COUNCIL VILLAGE COLLEGE PARISH UNION SCHOOL TRUST BAND BOARD CLUB GROUP HOSPICE LEGION RANCH FARMS MEDIA GRAIN PARTNERS CENTER CENTRE".split(" "));
const mayBeSurname = (part: string) => {
  const words = part.toUpperCase().split(/[^\p{L}\d]+/u).filter(Boolean);
  const said = words.filter((w) => saysOrganisation(w));
  return words.length <= 3 && said.length === 1 && ALSO_SURNAMES.has(said[0]) && !words.includes("OF");
};
/**
 * May the other side of a case be shown? Only when every part of it says that it is a government or
 * an organisation: "Canada (Attorney General) and Jane Fiction" and "Pretend Ltd. (Fiction)" aren't.
 */
export function mayShowParty(side: string, person: (name: string) => boolean): boolean {
  if (isGovernment(side) || (OF_PLACE.test(side) && !/\s(?:and|&)\s|[,;()/]/i.test(side))) return true;
  const parts = side
    .replace(/,(?=\s*(?:ltd|limited|inc|incorporated|corp|corporation|llp|llc|ulc|lp)\b)/gi, "")
    .split(/\s+(?:and|et)\s+|\s*(?:&|[,;()/]|\bc\/o\b|\bo\/a\b)\s*/i)
    .filter((part) => /\p{L}/u.test(part));
  return !person(side) && parts.length > 0 && parts.every((part) => isGovernment(part) || (saysOrganisation(part) && !mayBeSurname(part) && !person(part)));
}

const NEWS_CAP = 100;
const unescape = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => (name ? ({ amp: "&", quot: '"', rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", nbsp: " ", eacute: "é", apos: "'" }[name.toLowerCase()] ?? all) : String.fromCodePoint(parseInt((dec ?? hex)!, dec ? 10 : 16)))).replace(/\s+/g, " ").trim();
/** Date, title and link of each release on the site's results page. The summary is left behind: it can name anyone. */
export function readNews(html: string): { date: string | null; title: string; page: string }[] | null {
  const start = html.indexOf('id="news-feed"');
  if (start < 0) return null;
  const items = html.slice(start).split(/<li\b/).slice(1);
  const releases = items.flatMap((item) => {
    const [, id, title] = /<div class="goa-title"><a href="announcements\.cfm\?xID=([\w-]+)"[^>]*>([\s\S]*?)<\/a>/.exec(item) ?? [];
    if (!id) return [];
    const day = Date.parse(`${unescape(/<div class="goa-date">([\s\S]*?)<\/div>/.exec(item)?.[1] ?? "")} UTC`);
    return [{ date: Number.isNaN(day) ? null : new Date(day).toISOString().slice(0, 10), title: unescape(title), page: `https://www.alberta.ca/announcements.cfm?xID=${id}` }];
  });
  // Every release links to its page once. More links than releases read means the page is laid out in a new way.
  const linked = new Set([...html.slice(start).matchAll(/announcements\.cfm\?xID=([\w-]+)/g)].map(([, id]) => id)).size;
  if (linked > new Set(releases.map((r) => r.page)).size) return null;
  // And with none at all, the page has to say so itself.
  return releases.length === 0 && !/no results found/i.test(html.slice(start)) ? null : releases;
}
/** Two or three capitalised words together that read as a person's name, whatever stands around them: "Minister Jane Fiction Opens Clinic". */
export const namesSomeone = (title: string, person: (name: string) => boolean) =>
  [...title.matchAll(/\p{Lu}[\p{L}'’.-]*(?:\s\p{Lu}[\p{L}'’.-]*)+/gu)].some(([run]) => {
    const words = run.split(/\s/);
    return words.some((_, i) => [2, 3].some((n) => i + n <= words.length && !words.slice(i, i + n).some(saysOrganisation) && person(words.slice(i, i + n).join(" "))));
  });

/** One address however it is written: http or https, with or without "www." and a slash at the end. */
const samePage = (address: string) => address.toLowerCase().replace(/^https?:\/\/(?:www\.)?/, "").replace(/^([^/]+):\d+/, "$1").replace(/\/(?=$|\?)/, "");

/** `ask` is shared by every connection to one process, so they wait in one line for each site. */
export const outsideServer = (ask: Ask) => {
  /** Companies an answer has led to, so a family is only ever followed from an organisation in our records. True: its name is our own organisation's. */
  const led = new Map<string, boolean>();
  return (): McpServer => build(ask, led);
};

function build(ask: Ask, led: Map<string, boolean>): McpServer {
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
        const org = known(slug, CONTRACTS.page);
        const found = await federalRows(ask, org, CONTRACTS, "vendor_name", ["reference_number", "procurement_id", "owner_org", "owner_org_title", "contract_date", "contract_value", "original_value", "solicitation_procedure", "number_of_bids", "reporting_period", "instrument_type", "comments_en"], ctx.mcpReq.signal);
        // Every row kept is this organisation's, so one contract reported under two spellings is one contract.
        const contracts = latestFederal(found.kept.map((row) => ({ ...row, vendor_name: org.name })))
          .map(({ row, cents: value, amendments }) => ({ joint: found.joint.has(row._id), reference: row.reference_number, department: english(row.owner_org_title), date: row.contract_date, cents: value, firstCents: cents(row.original_value), amendments, competition: row.solicitation_procedure || null, bids: row.number_of_bids || null }))
          .sort((a, b) => b.cents - a.cents);
        return answer({
          organisation: org.name,
          ...found.state,
          contracts: contracts.length,
          cents: sum(contracts),
          andAnotherName: totalOf(contracts.filter((c) => c.joint)),
          byDepartment: byDepartment(contracts),
          largest: contracts.slice(0, 20).map(({ joint, ...c }) => ({ ...c, ...(joint ? { andAnotherName: true } : {}) })),
          centsOnThisComputer: org.federal_cents,
          ...found.matching,
          notes: [BY_NAME, JOINT, MISSED, "centsOnThisComputer is only what was billed from Alberta, on the day the records here were downloaded. If it is higher than cents, either this search missed some spellings or a contract has been cut since. Give both figures and say so.", "Each contract is counted once, at its latest value. One paid by government card is counted quarter by quarter. Standing offers are left out: they are price lists.", "competition: OB bids were invited on the government's tendering site, TC bids were invited another way, such as by email, ST bids came from a list of qualified suppliers, AC notice was given that one supplier was about to be picked and nobody else qualified, TN no bids were asked for. Blank means the file doesn't say."],
          source: { title: "Proactive publication: contracts over $10,000", publisher: "Government of Canada", page: CONTRACTS.page, licence: "Open Government Licence – Canada", readOn: found.readAt },
        });
      }, FAILED),
  );

  server.registerTool(
    "find_federal_grants",
    {
      title: "Federal grants and contributions",
      description: "Asks open.canada.ca for federal grants and contributions to an organisation, with the province each went to. Rows marked as private people are dropped. Amounts are in cents.",
      inputSchema: z.object({ slug: slugField }).strict(),
      annotations: outside,
    },
    ({ slug }, ctx) =>
      tool(async () => {
        const org = known(slug, GRANTS.page);
        const found = await federalRows(ask, org, GRANTS, "recipient_legal_name", ["ref_number", "amendment_number", "amendment_date", "agreement_number", "recipient_type", "recipient_province", "recipient_city", "owner_org_title", "prog_name_en", "agreement_value", "agreement_start_date", "agreement_end_date"], ctx.mcpReq.signal);
        const newer = (a: FederalRow, b: FederalRow) => Number(b.amendment_number || 0) - Number(a.amendment_number || 0) || b.amendment_date.localeCompare(a.amendment_date) || Number(b._id) - Number(a._id);
        const agreements = agreementsIn(found.kept.filter((r) => r.recipient_type !== "P"));
        const grants = agreements
          .flatMap((rows) => {
            // The latest amount that can be read: a later change can leave it blank.
            const r = rows.filter((row) => cents(row.agreement_value) !== null).sort(newer)[0];
            return r ? [{ joint: found.joint.has(r._id), reference: r.ref_number, department: english(r.owner_org_title), program: r.prog_name_en || null, city: english(r.recipient_city) || null, province: r.recipient_province || null, start: r.agreement_start_date || null, end: r.agreement_end_date || null, cents: cents(r.agreement_value)!, amendments: Math.max(...rows.map((row) => Number(row.amendment_number) || 0)) }] : [];
          })
          .sort((a, b) => b.cents - a.cents);
        const provinces = [...new Set(grants.map((g) => g.province))];
        return answer({
          organisation: org.name,
          city: org.city,
          ...found.state,
          agreements: grants.length,
          cents: sum(grants),
          byProvince: provinces.map((province) => ({ province: province ?? "not given", ...totalOf(grants.filter((g) => g.province === province)) })).sort((a, b) => b.cents - a.cents),
          andAnotherName: totalOf(grants.filter((g) => g.joint)),
          withNoReadableAmount: agreements.length - grants.length,
          byDepartment: byDepartment(grants),
          largest: grants.slice(0, 20).map(({ joint, ...g }) => ({ ...g, ...(joint ? { andAnotherName: true } : {}) })),
          ...found.matching,
          notes: [BY_NAME, "Money to another province may have gone to another organisation. Compare the city and province with our record.", JOINT, MISSED, "What was agreed, not what was paid.", "Each agreement is counted once, at its latest amount. Rows are taken as one agreement when they share its number, and the department or both the start date and the program. Two first entries under one number are counted as two agreements. An agreement the file gives no number could be counted again when it changed."],
          source: { title: "Proactive disclosure: grants and contributions", publisher: "Government of Canada", page: GRANTS.page, licence: "Open Government Licence – Canada", readOn: found.readAt },
        });
      }, FAILED),
  );

  const gleifAt = (route: string) => new URL(`https://api.gleif.org/api/v1/lei-records${route}`);
  const changed = (route: string) => unreadable(ask, "GLEIF", gleifAt(route));
  const gleif = async (route: string, signal?: AbortSignal) => {
    const { data, readAt } = await ask(gleifAt(route), signal);
    const read = z.object({ data: z.unknown(), meta: z.object({ pagination: z.object({ total: z.number() }).optional() }).optional() }).safeParse(data);
    if (!read.success || !read.data.data) throw changed(route);
    return { data: read.data.data, total: read.data.meta?.pagination?.total, readAt };
  };
  const companies = async (route: string, signal?: AbortSignal) => {
    const { data, total, readAt } = await gleif(route, signal);
    const read = z.array(company).safeParse(data);
    if (!read.success) throw changed(route);
    return { list: read.data, total: Math.max(total ?? 0, read.data.length), readAt };
  };
  /** One company's record, or null when GLEIF has none there. */
  const oneCompany = async (route: string, signal?: AbortSignal) => {
    try {
      const { data, readAt } = await gleif(route, signal);
      const read = company.safeParse(data);
      if (!read.success) throw changed(route);
      return { company: read.data, readAt };
    } catch (error) {
      if (error instanceof Missing) return null;
      throw error;
    }
  };
  /** A company as shown. Being shown is what lets get_company_family follow it. `own`: its name is one our records already show. */
  const show = (c: Company, own = false, ours: (name: string) => boolean = () => false) => {
    const { lei, entity } = c.attributes;
    if (!own && readsAsPerson(entity.legalName.name)) return nameless(c);
    led.set(lei, own || led.get(lei) === true);
    const facts = companyFacts(c);
    for (const s of entity.successorEntities ?? []) if (s.lei && LEI.test(s.lei) && !led.has(s.lei)) led.set(s.lei, false);
    return { ...facts, otherNames: facts.otherNames.filter((o) => ours(o.name) || !readsAsPerson(o.name)), replacedBy: facts.replacedBy.filter((r) => LEI.test(r) || !readsAsPerson(r)) };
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
        const org = known(slug, REGISTER);
        const others = namesakes(org.slug);
        const { match, shownAs } = matcher(org, others);
        const ours = (name: string) => match(name) === "ours";
        const wholly = (name: string) => ours(name) && shownAs(name) === name;
        const asked = lookedUpAs(org.name);
        const read: Company[] = [];
        let [total, readAt] = [0, ""];
        for (let page = 1; page <= GLEIF_PAGES; page++) {
          const next = await companies(`?${new URLSearchParams({ "filter[entity.names]": asked, "page[size]": "100", "page[number]": String(page) })}`, ctx.mcpReq.signal);
          read.push(...next.list);
          total = next.total;
          readAt ||= next.readAt;
          if (read.length >= total || next.list.length === 0) break;
        }
        const matches = read.filter(notAPerson).filter(({ attributes: { entity } }) => [entity.legalName, ...(entity.otherNames ?? [])].some((n) => ours(n.name)));
        const notRead = Math.max(0, total - read.length);
        return answer({
          organisation: org.name,
          city: org.city,
          searchedFor: asked,
          complete: notRead === 0,
          sameName: matches.slice(0, 10).map((c) => show(c, wholly(c.attributes.entity.legalName.name), wholly)),
          sameNameInAll: matches.length,
          underOtherNames: read.length - matches.length,
          notRead,
          ...sharing(others),
          notes: [...(notRead ? [`Only the first ${read.length} of ${total} companies with these words in their name were read, so this company may be among the rest. A person can search the register by hand.`] : []), "The same name isn't proof of the same company. Compare the province, the city and the registered number.", "Not being here is ordinary: a company needs this number only for some financial dealings.", "replacedBy means it was merged or taken over.", "For parent companies and subsidiaries, pass the lei to get_company_family."],
          source: { title: "Global LEI index", publisher: "GLEIF", page: REGISTER, licence: "CC0", readOn: readAt },
        });
      }, FAILED),
  );

  server.registerTool(
    "get_company_family",
    {
      title: "A company's parents and subsidiaries",
      description: "Asks GLEIF which company puts this one in its accounts, directly and at the top, and which companies this one puts in its own. That is accounting, not a list of shareholders. Only for a company that find_company or this tool has already shown.",
      inputSchema: z.object({ lei: z.string().trim().toUpperCase().regex(LEI).describe("The 20-character lei from find_company") }).strict(),
      annotations: outside,
    },
    ({ lei }, ctx) =>
      tool(async () => {
        if (!led.has(lei)) return "Use find_company first. This tool only follows companies found from an organisation in our records since it was started.";
        const { signal } = ctx.mcpReq;
        const found = await oneCompany(`/${lei}`, signal);
        if (!found) return "GLEIF has no company under that lei.";
        if (!found.company.relationships?.["direct-parent"] || !found.company.relationships["ultimate-parent"]) throw changed(`/${lei}`);
        const parent = async (which: "direct-parent" | "ultimate-parent") => {
          const links = found.company.relationships?.[which]?.links ?? {};
          if (links["reporting-exception"]) {
            const reason = await gleif(`/${lei}/${which}-reporting-exception`, signal).then(({ data }) => (data as { attributes?: { reason?: string } }).attributes?.reason ?? "", (error) => (error instanceof Missing ? "" : Promise.reject(error as Error)));
            return { company: null, why: NO_PARENT[reason] ?? "It gives no parent." };
          }
          if (!links["lei-record"]) return { company: null, why: "Nothing on file." };
          const above = await oneCompany(`/${lei}/${which}`, signal);
          return above && notAPerson(above.company) ? { company: show(above.company), why: null } : { company: null, why: "The register names a parent, but its record can't be shown here. A person can open the page." };
        };
        const [directParent, topParent] = [await parent("direct-parent"), await parent("ultimate-parent")];
        const under = await companies(`/${lei}/direct-children?${new URLSearchParams({ "page[size]": "100" })}`, signal);
        const subsidiaries = under.list.filter(notAPerson).map((c) => show(c));
        return answer({
          company: show(found.company, led.get(lei)),
          directParent,
          topParent,
          subsidiaries: subsidiaries.map((s) => ("lei" in s ? { lei: s.lei, name: s.name, jurisdiction: s.jurisdiction, status: s.status } : s)),
          subsidiariesInAll: under.total,
          notes: ["A parent here is the company that puts this one in its accounts. It isn't a list of owners or shareholders.", "Having no parent on file is ordinary, and isn't proof that nobody owns it.", "Subsidiaries are only those with such a number, up to 100. subsidiariesInAll says how many the register has.", "The companies report this themselves."],
          source: { title: "Global LEI index", publisher: "GLEIF", page: REGISTER, licence: "CC0", readOn: found.readAt },
        });
      }, FAILED),
  );

  server.registerTool(
    "find_offshore_company",
    {
      title: "Offshore companies with an organisation's name",
      description: "Asks the Offshore Leaks Database (the Panama, Paradise, Pandora and other papers) for offshore companies with an organisation's name. It is asked for companies only, never the people in the papers.",
      inputSchema: z.object({ slug: slugField }).strict(),
      annotations: outside,
    },
    ({ slug }, ctx) =>
      tool(async () => {
        const org = known(slug, OFFSHORE);
        const asked = lookedUpAs(org.name);
        const [address, form] = [new URL(`${OFFSHORE}api/v1/reconcile`), { queries: JSON.stringify({ q0: { query: asked, limit: OFFSHORE_ROWS, type: OFFSHORE_COMPANY } }) }];
        const { data, readAt } = await ask(address, ctx.mcpReq.signal, form);
        const read = z.object({ q0: z.object({ result: z.array(z.object({ id: z.string().regex(/^\d+$/), name: z.string(), description: z.string().nullish(), types: z.array(z.object({ id: z.string() })) })) }) }).safeParse(data);
        const all = read.success ? read.data.q0.result : [];
        const rows = all.filter((r) => r.types.some((t) => t.id === OFFSHORE_COMPANY));
        // Only companies were asked for, so nothing but other kinds means the kinds have new names.
        if (!read.success || (all.length > 0 && rows.length === 0)) throw unreadable(ask, "The Offshore Leaks Database", address, form);
        const others = namesakes(org.slug);
        const { match, shownAs } = matcher(org, others);
        const words = nameParts(asked).key.split(" ");
        const show = (r: (typeof rows)[number], name = r.name) => ({ name, from: /from the (.+?) data\.?$/.exec(r.description ?? "")?.[1] ?? null, page: `${OFFSHORE}nodes/${r.id}` });
        const same = rows.filter((r) => match(r.name) === "ours");
        // One word inside a longer name says nothing: thousands of companies have "Delta" in theirs.
        const inside = words.length < 2 ? [] : rows.filter((r) => !same.includes(r) && ` ${nameParts(r.name).key} `.includes(` ${words.join(" ")} `) && !readsAsPerson(r.name));
        return answer({
          organisation: org.name,
          city: org.city,
          searchedFor: asked,
          sameName: same.map((r) => show(r, shownAs(r.name))),
          itsNameInALongerOne: inside.map((r) => show(r)),
          otherNames: rows.length - same.length - inside.length,
          ...sharing(others),
          fromTheDatabase: ICIJ_SAYS,
          notes: ["Matched by name only. Open the page and compare the address, the place and the dates before saying it is the same organisation. If that can't be checked, say so.", "itsNameInALongerOne may be a branch or a stranger.", ...(rows.length >= OFFSHORE_ROWS ? [`Only the ${OFFSHORE_ROWS} closest names were read.`] : []), "Finding none means only that these papers don't have that name. They are a few firms' files up to 2020, not a list of every offshore company."],
          source: { title: "Offshore Leaks Database", publisher: "International Consortium of Investigative Journalists", page: OFFSHORE, licence: "Open Database License, contents CC BY-SA", readOn: readAt },
        });
      }, FAILED),
  );

  server.registerTool(
    "find_court_decisions",
    {
      title: "Federal court and tribunal decisions",
      description: `Asks A2AJ, a Canadian open-law project, for decisions with an organisation as a party: ${Object.values(COURTS).join(", ")}. Alberta's own courts aren't in it. Gives the case's name, date and link, never its text.`,
      inputSchema: z.object({ slug: slugField }).strict(),
      annotations: outside,
    },
    ({ slug }, ctx) =>
      tool(async () => {
        const org = known(slug, CANLII);
        const town = OF_PLACE.exec(org.name)?.[1];
        const asked = town ?? lookedUpAs(org.name);
        const address = new URL("https://api.a2aj.ca/search");
        address.search = new URLSearchParams({ query: `"${asked}"`, search_type: "name", doc_type: "cases", size: String(DECISIONS), dataset: Object.keys(COURTS).join(","), sort_results: "newest_first" }).toString();
        const { data, readAt } = await ask(address, ctx.mcpReq.signal);
        const text = z.string().nullish();
        const read = z.object({ results: z.array(z.object({ dataset: z.string(), name_en: text, citation_en: text, document_date_en: text, url_en: text })) }).safeParse(data);
        const named = read.success ? read.data.results.filter((r) => r.name_en) : [];
        if (!read.success || (read.data.results.length > 0 && named.length === 0)) throw unreadable(ask, "A2AJ", address);
        const others = namesakes(org.slug);
        const { match } = matcher(org, others);
        const endings = new Set([org.name, ...org.spellings.map((s) => s.name)].flatMap((n) => nameParts(n).legal));
        const decisions = named.flatMap((r) => {
          const sides = (r.name_en ?? "").split(/\s+(?:v\.?|vs\.?|c\.)\s+/).map((side) => placeFirst(side.replace(/,?\s+et al\.?$/i, "").trim()));
          if (!sides.some((side) => match(side) === "ours")) return [];
          // Our own name stands in for the matching side, since a bracket in theirs can hold a person's. So a different ending has to be said.
          const another = sides.filter((side) => match(side) === "ours").flatMap((side) => nameParts(side).legal).filter((form) => !endings.has(form));
          return [{ ...(another.length ? { endingInTheCourtsRecord: another.join(" ") } : {}), parties: sides.map((side) => (match(side) === "ours" ? org.name : mayShowParty(side, readsAsPerson) ? side : "a party not shown, since the name may be a person's")), court: COURTS[r.dataset] ?? r.dataset, date: r.document_date_en?.slice(0, 10) ?? null, citation: r.citation_en ?? null, page: /^https:\/\/[a-z.-]+\.(?:gc\.ca|scc-csc\.ca)\//.test(r.url_en ?? "") ? r.url_en : null }];
        });
        return answer({
          organisation: org.name,
          city: org.city,
          searchedFor: asked,
          decisions,
          underOtherNames: named.length - decisions.length,
          ...(named.length < read.data.results.length ? { withNoNameToRead: read.data.results.length - named.length } : {}),
          ...sharing(others),
          notes: ["Matched by name only, so check that it is the same organisation.", ...(decisions.some((d) => "endingInTheCourtsRecord" in d) ? ["endingInTheCourtsRecord: the court's record ends the name another way than ours do, and that can mean another company."] : []), "Being in court isn't being in the wrong. Read how a case ended, and whether it was appealed, before saying anything about it.", "One dispute can have several decisions.", ...(town ? ["The courts write a town's or county's name in several ways, so finding none says little."] : []), "The courts ask that their decisions not be put where search engines can list them, so don't publish this list.", ...(read.data.results.length >= DECISIONS ? [`Only the newest ${DECISIONS} were read.`] : []), `Alberta's courts, settled cases and unpublished ones aren't here. A person can search those: ${CANLII}`],
          source: { title: "Canadian Legal Data", publisher: "A2AJ (Access to Algorithmic Justice), from the courts' own sites. Not an official version", page: "https://a2aj.ca/", readOn: readAt },
        });
      }, FAILED),
  );

  server.registerTool(
    "find_alberta_news",
    {
      title: "Alberta government news releases",
      description: "Asks www.alberta.ca for news releases that name an organisation, newest first. Gives each one's date, title and link.",
      inputSchema: z.object({ slug: slugField }).strict(),
      annotations: outside,
    },
    ({ slug }, ctx) =>
      tool(async () => {
        const org = known(slug, "https://www.alberta.ca/news");
        const asked = lookedUpAs(org.name);
        const address = new URL("https://www.alberta.ca/announcements.cfm");
        address.search = new URLSearchParams({ p: "Search", action: "Search", search_criteria: `"${asked}"` }).toString();
        const { data, readAt } = await ask(address, ctx.mcpReq.signal);
        const releases = readNews(String(data));
        if (!releases) throw unreadable(ask, "Alberta's news site", address);
        return answer({
          organisation: org.name,
          searchedFor: asked,
          releases: releases.map((r) => ({ ...r, title: namesSomeone(r.title, readsAsPerson) ? "Title not shown, since it may name a person" : r.title })),
          notes: [...(releases.length >= NEWS_CAP ? [`The site stops at the newest ${NEWS_CAP}, so there may be older ones.`] : []), "Since about 2015 the site mostly finds a name only in a release's title or summary, so finding none says little.", "The words were matched, not the organisation. Open the release to see that it is about this one.", "A release is what the government chose to say. Compare any amount in it with what was paid."],
          source: { title: "Alberta news releases", publisher: "Government of Alberta. Not an official version, and not endorsed by it", page: "https://www.alberta.ca/news", readOn: readAt },
        });
      }, FAILED),
  );

  server.registerTool(
    "find_old_copies",
    {
      title: "Old copies of an official page, or of a charity's home page",
      description: `Asks the Wayback Machine which copies it holds of one page, so a change can be dated. Give either url, for one page or file on an official site, or charity, for the home page a charity gave on its tax return. The page's address is sent to web.archive.org. Official sites: ${[...OFFICIAL].join(", ")}.`,
      inputSchema: z.object({ url: z.url().max(500).optional().describe("The full https address of one official page, with no search words in it"), charity: z.string().trim().min(9).max(20).optional().describe("The charity number (bn) from search_charities or get_charity") }).strict(),
      annotations: outside,
    },
    ({ url, charity: number }, ctx) =>
      tool(async () => {
        if ((url === undefined) === (number === undefined)) return "Give either url or charity, and not both.";
        const body = number === undefined ? null : charity(number);
        if (number !== undefined && !body) return "No charity in our records has that number. Use search_charities first.";
        const site = body?.site;
        if (body && (body.organisation?.maybe_person || readsAsPerson(body.name) || namesOfficeHolder(body.name))) return "This charity's name may hold a person's name, so its website isn't sent to another site. A person can look it up by hand: https://web.archive.org/";
        if (number !== undefined && !site) return "We have no website for that charity. It may not have given one on its return.";
        const page = new URL(site ? `https://${site}/` : url!);
        const refused = site ? null : whyNot(page);
        if (refused) return refused;
        const address = new URL("https://web.archive.org/cdx/search/cdx");
        address.search = new URLSearchParams({ url: page.href, matchType: "exact", output: "json", fl: "timestamp,original,statuscode,digest", filter: "statuscode:200", collapse: "digest", limit: "-40" }).toString();
        const { data, readAt } = await ask(address, ctx.mcpReq.signal);
        const rows = z.array(z.array(z.string())).safeParse(data);
        // No copies is an empty list. Anything else opens with a line that names the columns.
        if (!rows.success || (rows.data.length > 0 && rows.data[0].slice(0, 2).join() !== "timestamp,original") || rows.data.slice(1).some(([at]) => !/^\d{14}$/.test(at))) throw unreadable(ask, "The Wayback Machine", address);
        const copies = rows.data
          .slice(1)
          .filter(([, original]) => samePage(original) === samePage(page.href))
          .map(([at]) => ({ day: `${at.slice(0, 4)}-${at.slice(4, 6)}-${at.slice(6, 8)}`, open: `https://web.archive.org/web/${at}/${page.href}` }));
        return answer({
          page: page.href,
          copies: copies.reverse(),
          notes: ["Newest first, one for each time the page's content changed, up to 40. A page can change for small reasons, such as a date at the top.", "No copy doesn't mean the page didn't exist. A home page that only sends visitors on to another address shows none here.",
            " A changed page isn't proof that anyone hid something: open both copies and compare."],
          source: { title: "Wayback Machine", publisher: "Internet Archive", page: "https://web.archive.org/", readOn: readAt },
        });
      }, FAILED),
  );
  return server;
}
