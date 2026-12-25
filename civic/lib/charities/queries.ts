import { database } from "../money/db.ts";
import { wordsIn } from "../money/names.ts";
import { dollars } from "../money/rules.ts";
import { CATEGORIES, DESIGNATIONS, charityNumber } from "./read.ts";

/**
 * What the pages, the API and Claude's tools read about charities. Every figure is what the charity
 * itself reported to the Canada Revenue Agency, by the calendar year its own year ended in.
 */
type Value = string | number | null;
const all = <T>(sql: string, ...args: Value[]) => (database()?.prepare(sql).all(...args) ?? []) as T[];
const one = <T>(sql: string, ...args: Value[]) => database()?.prepare(sql).get(...args) as T | undefined;

export interface CharityYear {
  ended: string;
  year: number;
  /** This, spent, assets and debts are null when the charity left the box empty. */
  revenue: number | null;
  /** Null when it gave one figure for all governments together. */
  federal: number | null;
  provincial: number | null;
  municipal: number | null;
  government: number;
  charities: number;
  receipted: number;
  spent: number | null;
  programs: number;
  management: number;
  fundraising: number;
  gifts: number;
  pay: number;
  assets: number | null;
  debts: number | null;
  /** About a thousand times smaller than its other years, so it looks as if it was written in thousands of dollars. */
  inThousands: boolean;
}
type YearRow = Omit<CharityYear, "inThousands"> & { inThousands: number };
const LINES = "ended, year, revenue, federal, provincial, municipal, government, charities, receipted, spent, programs, management, fundraising, gifts, pay, assets, debts, in_thousands inThousands";
const asYear = (r: YearRow): CharityYear => ({ ...r, inThousands: r.inThousands === 1 });

export interface GiftLine {
  /** Null when the form gave no charity number, or one that isn't a charity's. */
  bn: string | null;
  name: string;
  city: string | null;
  cents: number;
  from: number;
  to: number;
  related: boolean;
  /** The number on the form was missing or wrong, and one charity in Canada has the name. */
  byName: boolean;
  /** The form gives a number, and no charity in these files has it. */
  numberNotFound: boolean;
}

/** What is shown where nobody can be named, by the reason kept with the gift. */
const NO_NAME: Record<string, string> = {
  person: "Not named here: no charity in these files has the number, or none was given, and the name may be a person’s",
  list: "A list it sent separately, which isn’t published: this may be many gifts",
  nobody: "The form doesn’t say who",
};
export const NOT_NAMED = NO_NAME.person;
const SHOWN_GIFTS = 40;

interface CharityRow {
  bn: string;
  org_id: number | null;
  name: string;
  legal: string | null;
  designation: string;
  category: string;
  city: string | null;
  province: string;
  whole: number;
  public_body: number;
  first_year: number;
  last_year: number;
  /** The host of the website the tax agency has on file for it, from the 2024 list. */
  site: string | null;
}

const describe = ({ designation, category, whole, org_id: _, public_body: __, ...c }: CharityRow) => ({ ...c, kind: DESIGNATIONS[designation] ?? "Registered charity", does: CATEGORIES[category] ?? null, whole: whole === 1 });

/** The years on hand, newest first, and which one is the last that nearly every charity has filed for. */
export function charityYears(): { years: number[]; full: number | null } {
  const rows = all<{ year: number; n: number }>("SELECT year, COUNT(DISTINCT y.bn) n FROM charity_year y JOIN charity c ON c.bn = y.bn WHERE c.province = 'AB' GROUP BY year ORDER BY year DESC");
  // Returns are due six months after a charity's year ends, so the newest file is always short.
  const most = Math.max(0, ...rows.map((r) => r.n));
  const years = rows.filter((r) => r.n >= most * 0.05);
  return { years: years.map((r) => r.year), full: years.find((r) => r.n >= most * 0.97)?.year ?? years[0]?.year ?? null };
}

function giftLines(mine: "from_bn" | "to_bn", bn: string): { list: GiftLine[]; count: number; cents: number } {
  const theirs = mine === "from_bn" ? "to_bn" : "from_bn";
  const rows = all<Omit<GiftLine, "related" | "byName" | "numberNotFound" | "name"> & { name: string | null; why: string | null; related: number; byName: number; numberNotFound: number }>(
    `SELECT CASE WHEN c.bn IS NULL THEN NULL ELSE g.${theirs} END bn, COALESCE(c.name, g.to_name) name, c.city, SUM(g.cents) cents, MIN(g.year) "from", MAX(g.year) "to", MAX(g.related) related, MIN(g.by_name) byName, g.no_name why, MIN(g.to_bn IS NOT NULL AND c.bn IS NULL) numberNotFound
     FROM gift g LEFT JOIN charity c ON c.bn = g.${theirs} WHERE g.${mine} = ? GROUP BY COALESCE(c.bn, g.to_name, g.no_name) ORDER BY cents DESC`,
    bn,
  );
  return { list: rows.slice(0, SHOWN_GIFTS).map(({ why, ...r }) => ({ ...r, name: r.name ?? NO_NAME[why ?? "person"], related: r.related === 1, byName: r.byName === 1, numberNotFound: r.numberNotFound === 1 })), count: rows.length, cents: rows.reduce((sum, r) => sum + r.cents, 0) };
}

export function charity(number: string) {
  const bn = charityNumber(number);
  const row = bn && one<CharityRow>("SELECT * FROM charity WHERE bn = ?", bn);
  if (!row) return null;
  const returns = all<YearRow>(`SELECT ${LINES} FROM charity_year WHERE bn = ? ORDER BY ended DESC`, row.bn).map(asYear);
  const gave = giftLines("from_bn", row.bn);
  const got = giftLines("to_bn", row.bn);
  return {
    ...describe(row),
    organisation: row.org_id === null ? null : (one<{ name: string; slug: string; grants_cents: number; maybe_person: number }>("SELECT name, slug, grants_cents, maybe_person FROM org WHERE id = ?", row.org_id) ?? null),
    returns,
    gave,
    got,
    /** Said when no gift is listed, because that has three different meanings. */
    gaveNothing: gave.count > 0 ? null : noGifts(row.whole === 1, returns.reduce((sum, r) => sum + r.gifts, 0)),
    gotNothing: got.count > 0 ? null : row.whole === 1 ? "No charity in these files listed a gift to it." : "No gift to it from an Alberta charity is in these files.",
    /** Charities it both gave to and got from. Ordinary between a body and its own foundation. */
    bothWays: all<{ bn: string }>("SELECT DISTINCT a.to_bn bn FROM gift a JOIN gift b ON b.from_bn = a.to_bn AND b.to_bn = a.from_bn WHERE a.from_bn = ?", row.bn).map((r) => r.bn),
  };
}

export type Charity = NonNullable<ReturnType<typeof charity>>;

/** The charities that are, by exact name, an organisation in the money records. */
export function charitiesOf(orgId: number) {
  return all<CharityRow>("SELECT * FROM charity WHERE org_id = ? ORDER BY last_year DESC, bn", orgId).map((row) => ({
    ...describe(row),
    latest: all<YearRow>(`SELECT ${LINES} FROM charity_year WHERE bn = ? ORDER BY ended DESC LIMIT 1`, row.bn).map(asYear)[0] ?? null,
  }));
}

/** Alberta charities by words in the name, or by number, the largest first. */
export function searchCharities(query: string, limit = 20) {
  const number = /\d{9}/.test(query) ? charityNumber(query) : null;
  const words = wordsIn(query);
  if (!number && words.length === 0) return [];
  const where = number ? "c.bn = ?" : `c.whole = 1 AND ${words.map(() => "UPPER(c.name || ' ' || COALESCE(c.legal, '')) LIKE ?").join(" AND ")}`;
  return all<{ bn: string; name: string; city: string | null; province: string; last_year: number; ended: string | null; revenue: number | null; government: number | null; slug: string | null }>(
    `SELECT c.bn, c.name, c.city, c.province, c.last_year, y.ended, y.revenue, y.government, o.slug FROM charity c LEFT JOIN org o ON o.id = c.org_id
     LEFT JOIN charity_year y ON y.bn = c.bn AND y.ended = (SELECT MAX(ended) FROM charity_year WHERE bn = c.bn) WHERE ${where} ORDER BY y.revenue DESC, c.name LIMIT ?`,
    ...(number ? [number] : words.map((w) => `%${w}%`)), limit,
  );
}

const noGifts = (whole: boolean, reported: number) =>
  !whole ? "No gift from it to an Alberta charity is in these files." : reported > 0 ? `Its returns add up to ${dollars(reported)} in gifts to other charities, but the files don’t list who got them.` : "It reported no gifts to other charities in these years.";

const IN_ALBERTA = "c.province = 'AB'";

/** Where Alberta's charities said a year's money came from. The parts add up to the total they reported, so a return with the total left blank is counted apart. */
export function charityIncome(year: number, publicBodies: boolean) {
  const row = one<Record<"count" | "revenue" | "federal" | "provincial" | "municipal" | "unsplit" | "receipted" | "charities" | "assets", number>>(
    `SELECT COUNT(DISTINCT CASE WHEN y.revenue IS NOT NULL THEN c.bn END) count, COALESCE(SUM(y.revenue), 0) revenue, COALESCE(SUM(y.federal), 0) federal, COALESCE(SUM(y.provincial), 0) provincial, COALESCE(SUM(y.municipal), 0) municipal,
       COALESCE(SUM(CASE WHEN y.federal IS NULL THEN y.government ELSE 0 END), 0) unsplit, COALESCE(SUM(y.receipted), 0) receipted, COALESCE(SUM(y.charities), 0) charities, COALESCE(SUM(y.assets), 0) assets
     FROM charity_year y JOIN charity c ON c.bn = y.bn WHERE ${IN_ALBERTA} AND y.year = ? AND y.revenue IS NOT NULL ${publicBodies ? "" : "AND c.public_body = 0"}`,
    year,
  );
  if (!row) return null;
  const noTotal = one<{ n: number }>(`SELECT COUNT(*) n FROM charity_year y JOIN charity c ON c.bn = y.bn WHERE ${IN_ALBERTA} AND y.year = ? AND y.revenue IS NULL ${publicBodies ? "" : "AND c.public_body = 0"}`, year)!.n;
  const known = row.federal + row.provincial + row.municipal + row.unsplit + row.receipted + row.charities;
  return { ...row, other: row.revenue - known, noTotal };
}

type Ranked = { bn: string; name: string; city: string | null; cents: number; revenue: number | null };

/** Alberta charities by what they reported in a year: money from governments, or everything a foundation holds. */
export const topCharities = (year: number, by: "government" | "assets", publicBodies: boolean, limit = 25) =>
  all<Ranked>(
    `SELECT c.bn, c.name, c.city, SUM(y.${by}) cents, SUM(y.revenue) revenue FROM charity_year y JOIN charity c ON c.bn = y.bn
     WHERE ${IN_ALBERTA} AND y.year = ? ${publicBodies ? "" : "AND c.public_body = 0"} ${by === "assets" ? "AND c.designation IN ('A', 'B')" : ""} GROUP BY c.bn HAVING cents > 0 ORDER BY cents DESC LIMIT ?`,
    year, limit,
  );

/** Alberta charities whose return for a year looks as if it was written in thousands of dollars, so every figure from it is far too small. */
export const inThousands = (year: number, publicBodies: boolean) =>
  all<{ bn: string; name: string }>(`SELECT DISTINCT c.bn, c.name FROM charity_year y JOIN charity c ON c.bn = y.bn WHERE ${IN_ALBERTA} AND y.year = ? AND y.in_thousands = 1 ${publicBodies ? "" : "AND c.public_body = 0"} ORDER BY c.name`, year);

/** The largest sums one charity gave another in a year, with an Alberta charity at either end. A list sent separately is many gifts, so it isn't among them. */
export const topGifts = (year: number, limit = 25) =>
  all<{ from: string; fromName: string; to: string | null; toName: string | null; cents: number; related: number }>(
    `SELECT g.from_bn "from", f.name fromName, t.bn "to", COALESCE(t.name, g.to_name) toName, SUM(g.cents) cents, MAX(g.related) related FROM gift g JOIN charity f ON f.bn = g.from_bn LEFT JOIN charity t ON t.bn = g.to_bn
     WHERE g.year = ? AND COALESCE(g.no_name, 'person') = 'person' AND (f.province = 'AB' OR t.province = 'AB') GROUP BY g.from_bn, COALESCE(t.bn, g.to_name) ORDER BY cents DESC LIMIT ?`,
    year, limit,
  ).map((g) => ({ ...g, toName: g.toName ?? NOT_NAMED, related: g.related === 1 }));
