import { KNOWN_ISSUES, SOUND_GRANTS } from "./known-issues.ts";
import { database } from "./db.ts";
import type { ManifestEntry } from "../../pipeline/fetch.ts";
import type { Lead, RuleId } from "./leads.ts";
import { questionFor } from "./rules.ts";
import { SOURCES } from "./sources.ts";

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

export interface Quality {
  builtOn: string;
  rows: { grants: number; soleSource: number; federal: number; duplicates: number; unreadable: number };
  names: { distinct: number; organisations: number; spellings: number; withheld: number };
  grantCents: { organisations: number; unnamed: number; people: number; small: number };
  kind: { trained: false } | { trained: true; heldOutPeople: number; peopleNamed: number; heldOutOrganisations: number; organisationsFound: number };
  match: { trained: false } | { trained: true; joinAt: number; askAt: number; heldOutSame: number; joined: number; heldOutDifferent: number; wronglyJoined: number };
  chance: Partial<Record<RuleId, number>>;
  leads: Partial<Record<RuleId, number>>;
}

export function quality(): Quality | null {
  const row = one<{ value: string }>("SELECT value FROM meta WHERE key = 'quality'");
  return row ? (JSON.parse(row.value) as Quality) : null;
}

export function sources() {
  const row = one<{ value: string }>("SELECT value FROM meta WHERE key = 'manifest'");
  const manifest = row ? (JSON.parse(row.value) as Record<string, ManifestEntry>) : {};
  return SOURCES.map((s) => ({ ...s, fetched: manifest[s.id] ?? null }));
}

/** "2024" → "2024-25", the way the province writes a fiscal year (April to March). */
export const yearLabel = (year: number) => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;

export function years(): number[] {
  return all<{ year: number }>("SELECT DISTINCT year FROM grant_total WHERE year >= 2014 ORDER BY year DESC").map((r) => r.year);
}

/** Every grant dollar of a year (or all years), by who it went to. The four parts add up to the file's total. */
export function grantParts(year?: number) {
  const where = year ? "WHERE year = ?" : "";
  const args = year ? [year] : [];
  const sum = (table: string) => one<{ cents: number; payments: number }>(`SELECT COALESCE(SUM(cents), 0) cents, COALESCE(SUM(payments), 0) payments FROM ${table} ${where}`, ...args) ?? { cents: 0, payments: 0 };
  return { organisations: sum("grant_total"), unnamed: sum("unnamed"), people: sum("people"), small: sum("small") };
}

export function byYear() {
  return all<{ year: number; cents: number }>(
    "SELECT year, SUM(cents) cents FROM (SELECT year, cents FROM grant_total UNION ALL SELECT year, cents FROM unnamed UNION ALL SELECT year, cents FROM people UNION ALL SELECT year, cents FROM small) WHERE year >= 2014 GROUP BY year ORDER BY year",
  );
}

export function ministries(year: number) {
  return all<{ ministry: string; cents: number; unnamed: number }>(
    `SELECT ministry, SUM(cents) cents, SUM(gap) unnamed FROM (
       SELECT ministry, cents, 0 gap FROM grant_total WHERE year = ? UNION ALL SELECT ministry, cents, cents FROM unnamed WHERE year = ?
       UNION ALL SELECT ministry, cents, 0 FROM people WHERE year = ? UNION ALL SELECT ministry, cents, 0 FROM small WHERE year = ?)
     GROUP BY ministry ORDER BY cents DESC`,
    year, year, year, year,
  );
}

export function programs(ministry: string, year: number) {
  return all<{ program: string; cents: number; payments: number; kind: "organisations" | "unnamed" | "people" | "small" }>(
    `SELECT program, SUM(cents) cents, SUM(payments) payments, kind FROM (
       SELECT program, cents, payments, 'organisations' kind FROM grant_total WHERE ministry = ? AND year = ?
       UNION ALL SELECT program, cents, payments, 'unnamed' FROM unnamed WHERE ministry = ? AND year = ?
       UNION ALL SELECT program, cents, payments, 'people' FROM people WHERE ministry = ? AND year = ?
       UNION ALL SELECT program, cents, payments, 'small' FROM small WHERE ministry = ? AND year = ?)
     GROUP BY program, kind ORDER BY cents DESC LIMIT 60`,
    ministry, year, ministry, year, ministry, year, ministry, year,
  );
}

export interface OrgRow {
  id: number;
  name: string;
  slug: string;
  city: string | null;
  public_body: number;
  person_named: number;
  grants_cents: number;
  sole_cents: number;
  federal_cents: number;
  sole_count: number;
  first_year: number | null;
  last_year: number | null;
}

export function topRecipients({ year, ministry, publicBodies = true, limit = 25 }: { year?: number; ministry?: string; publicBodies?: boolean; limit?: number }) {
  const where = [year ? "g.year = ?" : "", ministry ? "g.ministry = ?" : "", publicBodies ? "" : "o.public_body = 0"].filter(Boolean).join(" AND ");
  const args = [year, ministry].filter((v): v is string | number => v !== undefined);
  return all<{ name: string; slug: string; public_body: number; person_named: number; cents: number }>(
    `SELECT o.name, o.slug, o.public_body, o.person_named, SUM(g.cents) cents FROM grant_total g JOIN org o ON o.id = g.org_id ${where ? `WHERE ${where}` : ""} GROUP BY o.id ORDER BY cents DESC LIMIT ?`,
    ...args, limit,
  ).map((o) => (o.person_named ? { ...o, name: "A firm named after a person", slug: null } : o));
}

/** Finds organisations by any spelling the records use. Every word typed must appear. */
export function searchOrganisations(query: string, limit = 40): (OrgRow & { also: string | null })[] {
  const words = query.toUpperCase().replace(/[^A-Z0-9 ]+/gu, " ").split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
  if (words.length === 0) return [];
  const match = words.map(() => "UPPER(a.name) LIKE ?").join(" AND ");
  return all(
    `SELECT o.*, MIN(CASE WHEN UPPER(a.name) <> UPPER(o.name) THEN a.name END) also FROM alias a JOIN org o ON o.id = a.org_id WHERE ${match}
     GROUP BY o.id ORDER BY (o.grants_cents + o.sole_cents + o.federal_cents) DESC LIMIT ?`,
    ...words.map((w) => `%${w}%`), limit,
  );
}

export function organisation(slug: string) {
  const org = one<OrgRow>("SELECT * FROM org WHERE slug = ?", slug);
  if (!org) return null;
  return {
    ...org,
    spellings: all<{ name: string; score: number; records: number }>("SELECT name, score, records FROM alias WHERE org_id = ? ORDER BY records DESC", org.id),
    maybe: all<{ name: string; slug: string; score: number; cents: number }>(
      `SELECT o.name, o.slug, m.score, (o.grants_cents + o.sole_cents + o.federal_cents) cents FROM maybe_same m JOIN org o ON o.id = CASE WHEN m.a = ? THEN m.b ELSE m.a END WHERE m.a = ? OR m.b = ? ORDER BY m.score DESC LIMIT 12`,
      org.id, org.id, org.id,
    ),
    perYear: all<{ year: number; grants: number; sole: number }>(
      `SELECT year, SUM(g) grants, SUM(s) sole FROM (SELECT year, cents g, 0 s FROM grant_total WHERE org_id = ? UNION ALL SELECT year, 0, cents FROM contract WHERE org_id = ?) WHERE year >= 2014 GROUP BY year ORDER BY year`,
      org.id, org.id,
    ),
    grants: all<{ ministry: string; program: string; cents: number; payments: number; reversed: number; from: number; to: number }>(
      `SELECT ministry, program, SUM(cents) cents, SUM(payments) payments, SUM(reversed_cents) reversed, MIN(year) "from", MAX(year) "to" FROM grant_total WHERE org_id = ? AND ${SOUND_GRANTS} GROUP BY ministry, program ORDER BY cents DESC LIMIT 40`,
      org.id,
    ),
    cautions: KNOWN_ISSUES.filter((k) => one("SELECT 1 FROM grant_total WHERE org_id = ? AND ministry = ? AND year = ? LIMIT 1", org.id, k.ministry, k.year)),
    contracts: contractRows("c.org_id = ?", [org.id], 60),
    federal: all<{ buyer: string; date: string | null; cents: number; original_cents: number | null; amendments: number; description: string | null; procedure: string | null; bids: number | null }>(
      "SELECT buyer, date, cents, original_cents, amendments, description, procedure, bids FROM federal WHERE org_id = ? ORDER BY cents DESC LIMIT 40",
      org.id,
    ),
    leads: org.person_named ? [] : leadViews("l.org_id = ?", [org.id], "l.rule"),
  };
}
export type Organisation = NonNullable<ReturnType<typeof organisation>>;

export interface ContractRow {
  id: number;
  row: number;
  number: string;
  amendment: number;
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
  return all(`SELECT c.id, c.row, c.number, c.amendment, c.buyer, c.vendor, c.start, c.end, c.cents, c.services, c.reason, c.year FROM contract c WHERE ${where} ORDER BY c.start DESC, c.id LIMIT ?`, ...args, limit);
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

/** What a lead may call its vendor. A small firm that carries its owner's name isn't named. */
export const UNNAMED_VENDOR = "a small firm named after a person";

function leadViews(where: string, args: Value[], order: string, limit = 500) {
  return all<LeadRow>(`SELECT l.*, o.name, o.slug, o.person_named FROM lead l LEFT JOIN org o ON o.id = l.org_id WHERE ${where} ORDER BY ${order} LIMIT ?`, ...args, limit).map((row) => {
    const vendor = row.org_id === null ? "" : row.person_named ? UNNAMED_VENDOR : row.name!;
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
  return all<{ buyer: string }>("SELECT DISTINCT buyer FROM lead WHERE org_id IS NOT NULL ORDER BY buyer").map((r) => r.buyer);
}

export function leads({ rule, buyer }: { rule?: RuleId; buyer?: string } = {}): LeadView[] {
  const where = ["1 = 1", rule ? "l.rule = ?" : "", buyer ? "l.buyer = ?" : ""].filter(Boolean).join(" AND ");
  return leadViews(where, [rule, buyer].filter((v): v is string => Boolean(v)), "l.year_to DESC, l.cents DESC");
}

export function lead(id: string) {
  const view = leadViews("l.id = ?", [id], "l.id")[0];
  if (!view) return null;
  const marks = view.contractIds.map(() => "?").join(", ");
  const rows = contractRows(`c.id IN (${marks})`, view.contractIds, 300);
  // The description can carry the owner's name as easily as the vendor field.
  return { ...view, contracts: view.vendorSlug === null && view.vendor ? rows.map((r) => ({ ...r, vendor: null, services: null })) : rows };
}

/** New sole-source contracts by size, in steps of $5,000: the picture behind the $75,000 pattern. */
export function contractSizes() {
  return all<{ step: number; count: number }>(
    `SELECT cents / 500000 step, COUNT(*) count FROM contract WHERE amendment = 0 AND human_services = 0 AND reason IN ('g','h','i','l','z') AND cents >= 1000000 AND cents < 15000000 AND cents % 1000000 <> 0 AND cents <> 7500000 GROUP BY step ORDER BY step`,
  ).map((r) => ({ from: r.step * 5000, count: r.count }));
}

export function mlas() {
  return all<{ riding: string; name: string; title: string | null; party: string | null; email: string | null; phone: string | null }>("SELECT * FROM mla ORDER BY riding");
}
export type Mla = ReturnType<typeof mlas>[number];
