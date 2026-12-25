import type { CharityCounts } from "../../pipeline/charities.ts";
import type { CorporationCounts } from "../../pipeline/corporations.ts";
import { charitiesOf } from "../charities/queries.ts";
import { corporationsOf } from "./corporation-queries.ts";
import { aboutBodies } from "./corporations.ts";
import { KNOWN_ISSUES, NOT_TAKEN_BACK, SOUND_GRANTS } from "./known-issues.ts";
import { database } from "./db.ts";
import { nameParts, wordsIn } from "./names.ts";
import { mayBeAPerson } from "./private.ts";
import { KindModel } from "./recipient-kind.ts";
import { hiddenPeople, sameMember } from "../roles/hidden.ts";
import { albertaDay } from "../today.ts";
import type { ManifestEntry } from "../../pipeline/fetch.ts";
import { EVERY_DEPARTMENT, type Lead, type Luck, type RuleId } from "./leads.ts";
import { nonprofitStatus } from "./registers.ts";
import { questionFor } from "./rules.ts";
import { ROLE_SOURCES, SOURCES } from "./sources.ts";

/**
 * Everything the money screens and the API read. One way in, so a rule about what may be shown
 * (a person-named business stays unnamed in a lead, a small total isn't broken down) holds
 * everywhere. Every function answers null or an empty list when the data hasn't been built.
 */
type Value = string | number | null;
function all<T>(sql: string, ...values: Value[]): T[] {
  const db = database();
  return db ? (db.prepare(sql).all(...values) as T[]).map((row) => ({ ...row })) : [];
}
function one<T>(sql: string, ...values: Value[]): T | null {
  return all<T>(sql, ...values)[0] ?? null;
}

export function isBuilt(): boolean {
  return database() !== null;
}

/** Who a grant went to. All but "organisations" are only counted, never named. */
export type GrantKind = "organisations" | "unnamed" | "people" | "unsure" | "small";
export type PaidKind = "organisations" | "pooled" | "people" | "unsure" | "small";

export interface Quality {
  builtOn: string;
  rows: { grants: number; soleSource: number; federal: number; paid: number; duplicates: number; mayRepeat: number; unreadable: number; offices: number };
  registers: { nonprofits: number; nonprofitsMatched: number; nonprofitsWithheld: number; charities: CharityCounts; corporations: CorporationCounts; listed: number };
  names: { distinct: number; organisations: number; spellings: number; withheld: number };
  grantCents: Record<GrantKind, number>;
  paidCents: Record<PaidKind, number>;
  kind: { trained: false } | { trained: true; heldOutPeople: number; peopleNamed: number; heldOutOrganisations: number; organisationsFound: number };
  match: { trained: false } | { trained: true; joinAt: number; askAt: number; heldOutSame: number; joined: number; heldOutDifferent: number; wronglyJoined: number };
  chance: Partial<Record<RuleId, Luck>>;
  leads: Partial<Record<RuleId, number>>;
}

export function quality(): Quality | null {
  const row = one<{ value: string }>("SELECT value FROM meta WHERE key = 'quality'");
  return row ? (JSON.parse(row.value) as Quality) : null;
}

export function sources() {
  const row = one<{ value: string }>("SELECT value FROM meta WHERE key = 'manifest'");
  const manifest = row ? (JSON.parse(row.value) as Record<string, ManifestEntry>) : {};
  return [...SOURCES, ...ROLE_SOURCES].map((s) => ({ ...s, fetched: manifest[s.id] ?? null }));
}

/** The day the oldest of the files here was downloaded: the records can't be fresher than that. */
export function downloadedOn(): string | null {
  const days = sources().flatMap((s) => (s.fetched ? [albertaDay(new Date(s.fetched.fetchedAt))] : []));
  return days.sort()[0] ?? null;
}

/** "2024" → "2024-25", the way the province writes a fiscal year (April to March). */
export const yearLabel = (year: number) => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;

export function years(): number[] {
  return all<{ year: number }>("SELECT DISTINCT year FROM grant_total WHERE year >= 2014 ORDER BY year DESC").map((r) => r.year);
}

/** Every grant row in one shape, whoever it went to. `inside` marks money granted to the province's own funds and departments. */
const GRANTS = `(SELECT 'organisations' kind, g.ministry, g.program, g.year, g.payments, g.cents, o.public_body = 2 AND ${NOT_TAKEN_BACK} inside FROM grant_total g JOIN org o ON o.id = g.org_id
  UNION ALL SELECT kind, ministry, program, year, payments, cents, 0 FROM rest)`;

type Part = { cents: number; payments: number };

/** Every grant dollar of a year (or all years, or one ministry's), by who it went to. The parts add up to the file's total; `inside` is within organisations. */
export function grantParts(year?: number, ministry?: string): Record<GrantKind | "inside" | "all", Part> {
  const where = [year ? "year = ?" : "", ministry ? "ministry = ?" : ""].filter(Boolean).join(" AND ");
  const rows = all<Part & { kind: GrantKind; inside: number }>(
    `SELECT kind, inside, SUM(cents) cents, SUM(payments) payments FROM ${GRANTS} ${where ? `WHERE ${where}` : ""} GROUP BY kind, inside`,
    ...[year, ministry].filter((v): v is string | number => v !== undefined),
  );
  const add = (which: (row: (typeof rows)[number]) => boolean): Part => rows.filter(which).reduce((sum, r) => ({ cents: sum.cents + r.cents, payments: sum.payments + r.payments }), { cents: 0, payments: 0 });
  const of = (kind: GrantKind) => add((r) => r.kind === kind);
  return { organisations: of("organisations"), unnamed: of("unnamed"), people: of("people"), unsure: of("unsure"), small: of("small"), inside: add((r) => r.inside === 1), all: add(() => true) };
}

export function byYear() {
  return all<{ year: number; cents: number }>(
    `SELECT year, SUM(cents) cents FROM ${GRANTS} WHERE year >= 2014 GROUP BY year ORDER BY year`,
  );
}

export function ministries(year: number) {
  return all<{ ministry: string; cents: number; unnamed: number }>(
    `SELECT ministry, SUM(cents) cents, SUM(CASE WHEN kind = 'unnamed' THEN cents ELSE 0 END) unnamed FROM ${GRANTS} WHERE year = ? GROUP BY ministry ORDER BY cents DESC`,
    year,
  );
}

/**
 * A ministry's programs in a year, largest first, and one closing row for the rest, so the list
 * always adds up to the ministry's total. The rest can be negative: corrections sort last.
 */
export function programs(ministry: string, year: number, limit = 60): { list: { program: string; cents: number; payments: number; kind: GrantKind }[]; others: Part & { count: number } } {
  const rows = all<{ program: string; cents: number; payments: number; kind: GrantKind }>(
    `SELECT program, SUM(cents) cents, SUM(payments) payments, kind FROM ${GRANTS} WHERE ministry = ? AND year = ? GROUP BY program, kind ORDER BY cents DESC, program`,
    ministry, year,
  );
  const others = rows.slice(limit);
  return { list: rows.slice(0, limit), others: { count: others.length, cents: others.reduce((sum, r) => sum + r.cents, 0), payments: others.reduce((sum, r) => sum + r.payments, 0) } };
}

export interface OrgRow {
  id: number;
  name: string;
  slug: string;
  city: string | null;
  public_body: number;
  person_named: number;
  maybe_person: number;
  grants_cents: number;
  sole_cents: number;
  federal_cents: number;
  paid_cents: number;
  sole_count: number;
  first_year: number | null;
  last_year: number | null;
}

/** What a list calls a small firm that carries a person's name, or one professional's own corporation. */
export const UNNAMED_FIRM = "A firm that may be one person’s own (not named)";

export function topRecipients({ year, ministry, publicBodies = true, limit = 25 }: { year?: number; ministry?: string; publicBodies?: boolean; limit?: number }) {
  const where = [year ? "g.year = ?" : "", ministry ? "g.ministry = ?" : "", publicBodies ? "" : "o.public_body = 0"].filter(Boolean).join(" AND ");
  const args = [year, ministry].filter((v): v is string | number => v !== undefined);
  return all<{ name: string; slug: string; public_body: number; person_named: number; cents: number }>(
    `SELECT o.name, o.slug, o.public_body, o.person_named, SUM(g.cents) cents FROM grant_total g JOIN org o ON o.id = g.org_id ${where ? `WHERE ${where}` : ""} GROUP BY o.id ORDER BY cents DESC LIMIT ?`,
    ...args, limit,
  ).map((o) => (o.person_named ? { ...o, name: UNNAMED_FIRM, slug: null } : o));
}

/** The fiscal years with supplier payments, newest first. For one department, only the years it went by that name. */
export const paidYears = (buyer?: string) =>
  buyer
    ? all<{ year: number }>("SELECT year FROM paid WHERE buyer = ? UNION SELECT year FROM paid_other WHERE buyer = ? ORDER BY year DESC", buyer, buyer).map((r) => r.year)
    : all<{ year: number }>("SELECT DISTINCT year FROM paid ORDER BY year DESC").map((r) => r.year);

/** What departments paid suppliers in a year. `pooled` is the government's own lump of payees under $10,000. */
export function paidParts(year: number, buyer?: string) {
  const [where, args] = buyer ? ["year = ? AND buyer = ?", [year, buyer]] : ["year = ?", [year]];
  const other = all<{ kind: string; cents: number }>(`SELECT kind, SUM(cents) cents FROM paid_other WHERE ${where} GROUP BY kind`, ...args);
  const of = (kind: string) => other.find((o) => o.kind === kind)?.cents ?? 0;
  const parts = { organisations: one<{ cents: number }>(`SELECT COALESCE(SUM(cents), 0) cents FROM paid WHERE ${where}`, ...args)?.cents ?? 0, pooled: of("pooled"), people: of("people"), unsure: of("unsure"), small: of("small") };
  return { ...parts, all: Object.values(parts).reduce((sum, cents) => sum + cents, 0) };
}

export const paidByDepartment = (year: number) =>
  all<{ buyer: string; cents: number }>("SELECT buyer, SUM(cents) cents FROM (SELECT buyer, cents FROM paid WHERE year = ? UNION ALL SELECT buyer, cents FROM paid_other WHERE year = ?) GROUP BY buyer ORDER BY cents DESC", year, year);

export function topSuppliers({ year, buyer, publicBodies = true, limit = 25 }: { year: number; buyer?: string; publicBodies?: boolean; limit?: number }) {
  return all<{ name: string; slug: string; person_named: number; cents: number }>(
    `SELECT o.name, o.slug, o.person_named, SUM(p.cents) cents FROM paid p JOIN org o ON o.id = p.org_id WHERE p.year = ? ${buyer ? "AND p.buyer = ?" : ""} ${publicBodies ? "" : "AND o.public_body = 0"} GROUP BY o.id ORDER BY cents DESC LIMIT ?`,
    ...[year, ...(buyer ? [buyer] : []), limit],
  ).map((o) => (o.person_named ? { ...o, name: UNNAMED_FIRM, slug: null } : o));
}

/** A firm that carries its owner's name is listed without its town: together they say where one person works. */
const ORG_COLUMNS = "o.name, o.slug, CASE WHEN o.person_named THEN NULL ELSE o.city END city, o.public_body, o.grants_cents, o.sole_cents, o.federal_cents, o.paid_cents, o.sole_count, o.first_year, o.last_year";

/**
 * Finds organisations by any spelling the records use. Every word typed must appear. Firms named
 * after a person come last and in order of name, so a search can't be used as a league table of
 * people, and the answer doesn't say which they are.
 */
export function searchOrganisations(query: string, limit = 40): (Omit<OrgRow, "id" | "person_named" | "maybe_person"> & { also: string | null })[] {
  const words = wordsIn(query);
  if (words.length === 0) return [];
  const match = words.map(() => "UPPER(a.name) LIKE ?").join(" AND ");
  return all(
    `SELECT ${ORG_COLUMNS}, MIN(CASE WHEN UPPER(a.name) <> UPPER(o.name) THEN a.name END) also FROM alias a JOIN org o ON o.id = a.org_id WHERE ${match}
     GROUP BY o.id ORDER BY o.person_named, CASE WHEN o.person_named THEN 0 ELSE (o.grants_cents + MAX(o.sole_cents, o.paid_cents) + o.federal_cents) END DESC, o.name LIMIT ?`,
    ...words.map((w) => `%${w}%`), limit,
  );
}

/** Lines on Alberta's non-profit list, those still standing first. The status is put into plain words. */
function nonprofits(where: string, args: Value[], limit: number) {
  return all<{ name: string; kind: string; status: string; registered: string | null; city: string | null }>(`SELECT name, kind, status, registered, city FROM nonprofit WHERE ${where} ORDER BY status IN ('Active', 'Start', 'Liquid') DESC, registered DESC LIMIT ?`, ...args, limit).map((n) => ({ ...n, ...nonprofitStatus(n.status) }));
}

/** Non-profits on Alberta's list by words in the name, those still standing first. `slug` when public money put them in our records too. */
export function searchNonprofits(query: string, limit = 20) {
  const words = wordsIn(query);
  if (words.length === 0) return [];
  return all<{ name: string; kind: string; status: string; registered: string | null; city: string | null; slug: string | null }>(
    `SELECT n.name, n.kind, n.status, n.registered, n.city, o.slug FROM nonprofit n LEFT JOIN org o ON o.id = n.org_id WHERE ${words.map(() => "UPPER(n.name) LIKE ?").join(" AND ")}
     ORDER BY n.status IN ('Active', 'Start', 'Liquid') DESC, n.name, n.registered DESC LIMIT ?`,
    ...words.map((w) => `%${w}%`), limit,
  ).map((n) => ({ ...n, ...nonprofitStatus(n.status) }));
}

export function organisation(slug: string) {
  const org = one<OrgRow>("SELECT * FROM org WHERE slug = ?", slug);
  if (!org) return null;
  const count = (table: string, what = "*") => one<{ n: number }>(`SELECT COUNT(${what}) n FROM ${table} WHERE org_id = ?`, org.id)!.n;
  return {
    ...org,
    city: org.person_named ? null : org.city,
    /** How many of each there are. The lists below stop at the newest or the largest. */
    onRecord: { spellings: count("alias"), contracts: count("contract"), federal: count("federal"), grants: one<{ n: number }>(`SELECT COUNT(*) n FROM (SELECT 1 FROM grant_total WHERE org_id = ? AND ${SOUND_GRANTS} GROUP BY ministry, program)`, org.id)!.n },
    spellings: all<{ name: string; score: number; records: number }>("SELECT name, score, records FROM alias WHERE org_id = ? ORDER BY records DESC", org.id),
    maybe: all<{ name: string; slug: string; score: number; cents: number }>(
      `SELECT o.name, o.slug, m.score, (o.grants_cents + MAX(o.sole_cents, o.paid_cents) + o.federal_cents) cents FROM maybe_same m JOIN org o ON o.id = CASE WHEN m.a = ? THEN m.b ELSE m.a END WHERE m.a = ? OR m.b = ? ORDER BY m.score DESC LIMIT 12`,
      org.id, org.id, org.id,
    ),
    perYear: all<{ year: number; grants: number; sole: number }>(
      `SELECT year, SUM(g) grants, SUM(s) sole FROM (SELECT year, cents g, 0 s FROM grant_total WHERE org_id = ? UNION ALL SELECT year, 0, cents FROM contract WHERE org_id = ? AND repeat = 0) WHERE year >= 2014 GROUP BY year ORDER BY year`,
      org.id, org.id,
    ),
    grants: all<{ ministry: string; program: string; cents: number; payments: number; reversed: number; from: number; to: number }>(
      `SELECT ministry, program, SUM(cents) cents, SUM(payments) payments, SUM(reversed_cents) reversed, MIN(year) "from", MAX(year) "to" FROM grant_total WHERE org_id = ? AND ${SOUND_GRANTS} GROUP BY ministry, program ORDER BY cents DESC LIMIT 40`,
      org.id,
    ),
    cautions: KNOWN_ISSUES.filter((k) => one("SELECT 1 FROM grant_total WHERE org_id = ? AND ministry = ? AND year = ? LIMIT 1", org.id, k.ministry, k.year)),
    contracts: contractRows("c.org_id = ?", [org.id], 60),
    paid: all<{ buyer: string; year: number; cents: number }>("SELECT buyer, year, cents FROM paid WHERE org_id = ? ORDER BY year DESC, cents DESC", org.id),
    federal: all<{ buyer: string; date: string | null; cents: number; original_cents: number | null; amendments: number; description: string | null; procedure: string | null; bids: number | null }>(
      "SELECT buyer, date, cents, original_cents, amendments, description, procedure, bids FROM federal WHERE org_id = ? ORDER BY cents DESC LIMIT 40",
      org.id,
    ),
    leads: org.person_named ? [] : leadViews("l.org_id = ?", [org.id], "l.rule"),
    /** Lines on Alberta's non-profit list with exactly this name, open ones first. */
    nonprofit: nonprofits("org_id = ?", [org.id], 5),
    charities: charitiesOf(org.id),
    /** Federal companies, non-profits and co-operatives that share its name, or its charity's business number. */
    corporations: corporationsOf(org.id),
  };
}
export type Organisation = NonNullable<ReturnType<typeof organisation>>;

export interface ContractRow {
  id: number;
  row: number;
  number: string;
  amendment: number;
  /** 1: probably an earlier row entered again. Listed, but not added up. */
  repeat: number;
  buyer: string;
  vendor: string | null;
  start: string;
  end: string;
  cents: number;
  services: string | null;
  reason: string;
  year: number;
}

function contractRows(where: string, args: Value[], limit: number): ContractRow[] {
  return all(`SELECT c.id, c.row, c.number, c.amendment, c.repeat, c.buyer, c.vendor, c.start, c.end, c.cents, c.services, c.reason, c.year FROM contract c WHERE ${where} ORDER BY c.start DESC, c.id LIMIT ?`, ...args, limit);
}

interface LeadRow {
  id: string;
  rule: RuleId;
  org_id: number | null;
  buyer: string;
  year_from: number;
  year_to: number;
  cents: number;
  strength: number;
  facts: string;
  contracts: string;
  name: string | null;
  slug: string | null;
  person_named: number | null;
}


function leadViews(where: string, args: Value[], order: string, limit = 500) {
  return all<LeadRow>(`SELECT l.*, o.name, o.slug, o.person_named FROM lead l LEFT JOIN org o ON o.id = l.org_id WHERE ${where} ORDER BY ${order} LIMIT ?`, ...args, limit).map((row) => {
    const vendor = row.org_id === null ? "" : row.person_named ? "a firm that may be one person’s own" : row.name!;
    const lead = { rule: row.rule, buyer: row.buyer, cents: row.cents, yearFrom: row.year_from, yearTo: row.year_to, facts: JSON.parse(row.facts) as Lead["facts"] };
    return {
      id: row.id,
      ...lead,
      vendor,
      vendorSlug: row.person_named ? null : row.slug,
      years: row.year_from === row.year_to ? yearLabel(row.year_from) : `${yearLabel(row.year_from)} to ${yearLabel(row.year_to)}`,
      question: questionFor(lead, vendor),
      contractIds: JSON.parse(row.contracts) as number[],
    };
  });
}
export type LeadView = ReturnType<typeof leadViews>[number];

export function buyers(): string[] {
  return all<{ buyer: string }>("SELECT DISTINCT buyer FROM lead WHERE buyer <> ? ORDER BY buyer", EVERY_DEPARTMENT).map((r) => r.buyer);
}

/** Departments as the contract list names them, whatever year. */
export const departments = (): string[] => all<{ buyer: string }>("SELECT DISTINCT buyer FROM contract ORDER BY buyer").map((r) => r.buyer);

export function leads({ rule, buyer }: { rule?: RuleId; buyer?: string } = {}): LeadView[] {
  const where = ["1 = 1", rule ? "l.rule = ?" : "", buyer ? "l.buyer = ?" : ""].filter(Boolean).join(" AND ");
  return leadViews(where, [rule, buyer].filter((v): v is string => Boolean(v)), "l.year_to DESC, l.cents DESC", -1); // -1: all of them
}

export function lead(id: string) {
  const view = leadViews("l.id = ?", [id], "l.id")[0];
  if (!view) return null;
  const marks = view.contractIds.map(() => "?").join(", ");
  const rows = contractRows(`c.id IN (${marks})`, view.contractIds, 300);
  // Judged row by row: a question about a whole department still lists small firms that carry their
  // owner's name, and the description can carry it as easily as the vendor field.
  const hidden = new Set(all<{ id: number }>(`SELECT c.id FROM contract c LEFT JOIN org o ON o.id = c.org_id WHERE c.id IN (${marks}) AND (o.id IS NULL OR o.person_named = 1)`, ...view.contractIds).map((r) => r.id));
  // Only for a supplier we name, and only a body that is open: a closed one of the same name is more likely another.
  const federal = view.vendorSlug === null ? null : (corporationsOf(one<{ id: number }>("SELECT id FROM org WHERE slug = ?", view.vendorSlug)!.id).find((c) => c.stands) ?? null);
  return { ...view, federal: federal && { ...federal, ...aboutBodies([federal]) }, contracts: rows.map((r) => (hidden.has(r.id) ? { ...r, vendor: null, services: null } : r)) };
}

/** New sole-source contracts by size, in steps of $5,000: the picture behind the $75,000 pattern. */
export function contractSizes() {
  return all<{ step: number; count: number }>(
    `SELECT cents / 500000 step, COUNT(*) count FROM contract WHERE amendment = 0 AND repeat = 0 AND human_services = 0 AND reason IN ('g','h','i','l','z') AND cents >= 1000000 AND cents < 15000000 AND cents % 1000000 <> 0 AND cents <> 7500000 GROUP BY step ORDER BY step`,
  ).map((r) => ({ from: r.step * 5000, count: r.count }));
}

/** Who sits for each riding. The name is "" for someone data/hidden-people.txt hides, whether or not the records were rebuilt since. */
export function mlas() {
  const codes = [...hiddenPeople()];
  const hidden = all<{ given: string; surname: string; place: string | null }>(`SELECT given, surname, place FROM role WHERE person IN (${codes.map(() => "?").join(", ")})`, ...codes);
  return all<{ riding: string; name: string; title: string | null; party: string | null; email: string | null; phone: string | null }>("SELECT * FROM mla ORDER BY riding").map((m) =>
    hidden.some((h) => sameMember(h, m)) ? { riding: m.riding, name: "", title: null, party: null, email: null, phone: null } : m,
  );
}
export type Mla = ReturnType<typeof mlas>[number];

/** Other organisations whose name is the same but for its legal ending or a note in brackets: "Pretend Paving Ltd." and "Pretend Paving ULC". */
export function namesakes(slug: string): { name: string; slug: string }[] {
  const org = one<{ id: number; name: string }>("SELECT id, name FROM org WHERE slug = ?", slug);
  if (!org) return [];
  const { key } = nameParts(org.name);
  const base = key.toLowerCase().replace(/ /g, "-").slice(0, 70);
  return all<{ name: string; slug: string }>("SELECT name, slug FROM org WHERE id <> ? AND (slug = ? OR slug GLOB ?) ORDER BY name", org.id, base, `${base}-[0-9]*`).filter((o) => nameParts(o.name).key === key);
}

let judged: { text: string; model: KindModel } | null = null;
/** Could a name in another register be a person's or a family's? The model is the one the records were built with. */
export function readsAsPerson(name: string): boolean {
  const text = one<{ value: string }>("SELECT value FROM meta WHERE key = 'kind-model'")?.value;
  if (text && judged?.text !== text) judged = { text, model: KindModel.fromText(text) };
  return mayBeAPerson(name, text ? judged!.model : null);
}
