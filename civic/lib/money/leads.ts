import { daysBetween } from "../dates.ts";
import { tokens } from "./names.ts";
import { seeded, shuffle } from "./recipient-kind.ts";

/**
 * Patterns in the sole-source records that deserve a question. Not findings, not scores of how
 * suspicious anyone is: each rule is a plain, published test applied the same way to every
 * department and vendor, with the exact rows behind it and the ordinary reasons it can happen
 * (lib/money/rules.ts). There is no combined score, because adding up unlike questions would
 * read as a verdict.
 *
 * Every rule here works on organisations and departments. None looks at, or can be pointed at, a
 * private person: contracts whose vendor's name was withheld have no orgId and are skipped.
 */
export interface Contract {
  id: number;
  /** Row in the government's own file, so anyone can look it up. */
  row: number;
  number: string;
  /** The number without its amendment mark. Used to group rows, never stored: it may spell out a name. */
  base: string | null;
  amendment: boolean;
  /** Numbered as a continuation of this vendor's earlier contract. Not counted as a new one. */
  followOn: boolean;
  buyer: string;
  orgId: number | null;
  vendor: string | null;
  start: string;
  end: string;
  cents: number;
  services: string | null;
  /** The province's code for why there was no competition, "a" to "l", or "z" for none of them. */
  reason: string;
  year: number;
  humanServices: boolean;
  /** Probably an earlier row entered again. Left out of every rule. */
  repeat?: boolean;
}

export type RuleId = "outside-rules" | "split" | "grew" | "only-supplier-again" | "urgent-again" | "urgent-long" | "under-the-line";

export interface Lead {
  id: string;
  rule: RuleId;
  /** Null when the pattern is about a department as a whole. */
  orgId: number | null;
  buyer: string;
  yearFrom: number;
  yearTo: number;
  cents: number;
  /** Orders leads inside one rule only (usually dollars). Never compared between rules. */
  strength: number;
  facts: Record<string, number | string | string[]>;
  contracts: number[];
}

/** Alberta departments must not sole-source services from $10,000 up to this, outside the listed situations. */
export const LINE = 75_000_00;
const FLOOR = 10_000_00;

/**
 * Situations where the province's rules expect no competition whatever the amount: charities,
 * public bodies and non-profits, health and social services, other entities, sport venues,
 * lawyers, treasury. Asking "why wasn't this tendered?" of those would be noise.
 */
const NOT_COMPETITIVE = new Set(["a", "b", "c", "d", "e", "f", "j", "k"]);

const YEARS_LOOKED_AT = 3;

/** Stands in for a department's name when the pattern is across the whole government. */
export const EVERY_DEPARTMENT = "All departments together";

interface Options {
  publicBodies?: ReadonlySet<number>;
}

export function findLeads(every: Contract[], { publicBodies = new Set() }: Options = {}): Lead[] {
  const all = every.filter((c) => !c.repeat);
  const usable = all.filter((c): c is Contract & { orgId: number } => c.orgId !== null && !c.humanServices && !publicBodies.has(c.orgId));
  const asked = usable.filter((c) => !NOT_COMPETITIVE.has(c.reason));
  return [
    ...outsideRules(usable),
    ...split(asked),
    ...grew(asked),
    ...onlySupplierAgain(asked),
    ...urgentAgain(asked),
    ...urgentLong(asked),
    // About the department's own contracting, so every contract counts, whoever the vendor is.
    ...underTheLine(all.filter((c) => isNew(c) && !c.humanServices && !NOT_COMPETITIVE.has(c.reason))),
  ];
}

type Known = Contract & { orgId: number };

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

const isNew = (c: Contract) => !c.amendment && !c.followOn;
/** How many contracts a list of rows is about: rows that share a number are one. */
const distinct = (contracts: Contract[]) => new Set(contracts.map((c) => c.base ?? `row${c.row}`)).size;

const sum = (contracts: Contract[]) => contracts.reduce((total, c) => total + c.cents, 0);

function lead(rule: RuleId, contracts: Contract[], facts: Lead["facts"], strength = sum(contracts), orgId = contracts[0].orgId): Lead {
  const years = contracts.map((c) => c.year);
  const ids = contracts.map((c) => c.id).sort((a, b) => a - b);
  const first = [...contracts].sort((a, b) => a.start.localeCompare(b.start) || a.number.localeCompare(b.number) || a.row - b.row)[0];
  return {
    // Named after its earliest contract, not a row or a database number, so a person's notes still
    // point at the same question after the government adds rows and the data is rebuilt.
    id: `${rule}-${shortHash([first.buyer, orgId === null ? "all" : first.vendor, first.number, first.start].join("|"))}`,
    rule,
    orgId,
    buyer: contracts[0].buyer,
    yearFrom: Math.min(...years),
    yearTo: Math.max(...years),
    cents: sum(contracts),
    strength,
    facts,
    contracts: ids,
  };
}

/** FNV-1a, 32 bits, in base 36: a short label for an address, nothing secret about it. */
function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** The province's own label: sole-sourced outside every situation its policy allows. */
function outsideRules(contracts: Known[]): Lead[] {
  const groups = groupBy(contracts.filter((c) => c.reason === "z"), (c) => `${c.buyer}|${c.orgId}`);
  return [...groups.values()].map((every) => {
    const [given, extended] = [onePerNumber(every), every.filter((c) => !isNew(c))];
    const group = [...given, ...extended];
    return lead("outside-rules", group, { count: distinct(group), onlyAmendments: Number(group.every((c) => c.amendment)), mixed: Number(given.length > 0 && extended.length > 0) });
  });
}

/** One new contract per number: when a number is printed with two amounts, the larger row stands for it. */
function onePerNumber(contracts: Known[]): Known[] {
  return [...groupBy(contracts.filter(isNew), (c) => c.base ?? `row${c.row}`).values()].map((rows) => rows.reduce((best, c) => (c.cents > best.cents ? c : best)));
}

/** "SuperNet NGN Services UID30317": one line per circuit. Different IDs are different jobs, by the file's own account. */
const siteId = (c: Contract) => /\b(?:UID|AX)\d+/i.exec(c.services ?? "")?.[0].toUpperCase();
const differentSites = (a: Contract, b: Contract) => siteId(a) !== undefined && siteId(b) !== undefined && siteId(a) !== siteId(b);

/**
 * Several contracts, each under the line, close together, for similar work and with the same reason
 * given, that pass it when added up. One lead per department and vendor, however many times it happened.
 */
function split(contracts: Known[]): Lead[] {
  const leads: Lead[] = [];
  for (const whole of groupBy(contracts, (c) => `${c.buyer}|${c.orgId}`).values()) {
    const originals = onePerNumber(whole).sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id);
    const group = originals.filter((c) => c.cents >= FLOOR && c.cents < LINE);
    const clusters: Known[][] = [];
    const used = new Set<number>();
    for (const first of group) {
      // Confidential work is described too vaguely to say whether two jobs are one.
      if (used.has(first.id) || first.reason === "i") continue;
      const near = group.filter((c) => !used.has(c.id) && c.start >= first.start && daysBetween(first.start, c.start) <= 90 && c.reason === first.reason && similarWork(first, c) && !differentSites(first, c));
      if (near.length < 2 || sum(near) < LINE) continue;
      // A department that also gave this supplier a contract over $75,000 for the same work wasn't keeping it under the line.
      if (originals.some((c) => c.cents >= LINE && Math.abs(daysBetween(first.start, c.start)) <= 90 && similarWork(first, c))) continue;
      near.forEach((c) => used.add(c.id));
      clusters.push(near);
    }
    if (clusters.length === 0) continue;
    const all = clusters.flat();
    leads.push(lead("split", all, { count: all.length, times: clusters.length, largestCents: Math.max(...all.map((c) => c.cents)) }));
  }
  return leads;
}

const PLAIN = new Set("THE OF AND FOR TO IN A AN ON WITH BY AT AS SERVICES SERVICE PROVIDE PROVISION PROVIDING CONTRACT ALBERTA GOVERNMENT GOA PROJECT".split(" "));

/** Do two descriptions share a good part of their telling words? Descriptions are short, so a third is a lot. */
export function similarWork(a: Contract, b: Contract): boolean {
  if (a === b) return true;
  const words = (c: Contract) => new Set(tokens(c.services ?? "").filter((w) => w.length > 2 && !PLAIN.has(w) && !/^\d+$/.test(w)));
  const [x, y] = [words(a), words(b)];
  if (x.size === 0 || y.size === 0) return false;
  const shared = [...x].filter((w) => y.has(w));
  // "Fraud investigation" and "workplace investigation" share a word, not a job.
  if (shared.every((w) => w.startsWith("INVESTIGATION"))) return false;
  return shared.length / Math.min(x.size, y.size) >= 1 / 3;
}

/**
 * Contracts that started under the line and passed it through amendments, or more than doubled and
 * by over $100,000. One lead per department and vendor.
 */
function grew(contracts: Known[]): Lead[] {
  const grown = new Map<string, { original: Known; amendments: Known[] }[]>();
  for (const group of groupBy(contracts.filter((c) => c.base), (c) => `${c.buyer}|${c.orgId}|${c.base}`).values()) {
    const originals = group.filter(isNew);
    const amendments = group.filter((c) => c.amendment && c.cents > 0);
    // Two originals under one number can't be told apart from a standing number reused, so leave them.
    if (originals.length !== 1 || amendments.length === 0) continue;
    const [start, added] = [originals[0].cents, sum(amendments)];
    if (!(start < LINE && start + added >= LINE) && !(added > start && added >= 100_000_00)) continue;
    const key = `${originals[0].buyer}|${originals[0].orgId}`;
    grown.set(key, [...(grown.get(key) ?? []), { original: originals[0], amendments }]);
  }
  return [...grown.values()].map((list) => {
    const originalCents = sum(list.map((g) => g.original));
    const addedCents = sum(list.flatMap((g) => g.amendments));
    return lead("grew", list.flatMap((g) => [g.original, ...g.amendments]), {
      count: list.length,
      originalCents,
      addedCents,
      times: Math.round(((originalCents + addedCents) / Math.max(1, originalCents)) * 10) / 10,
      passedLine: list.filter((g) => g.original.cents < LINE).length,
    }, addedCents);
  });
}

/** The densest run of `YEARS_LOOKED_AT` fiscal years, if `count` finds at least `least` in it. */
function busiestYears(group: Known[], least: number, count: (run: Known[]) => number = distinct): Known[] | null {
  let best: Known[] | null = null;
  for (const from of new Set(group.map((c) => c.year))) {
    const run = group.filter((c) => c.year >= from && c.year < from + YEARS_LOOKED_AT);
    if (count(run) >= least && (!best || run.length > best.length || (run.length === best.length && sum(run) > sum(best)))) best = run;
  }
  return best;
}

/** "Only one supplier can do it", said again and again about the same supplier. */
function onlySupplierAgain(contracts: Known[]): Lead[] {
  const groups = groupBy(contracts.filter((c) => c.reason === "g" && isNew(c)), (c) => `${c.buyer}|${c.orgId}`);
  return [...groups.values()].flatMap((group) => {
    const run = busiestYears(onePerNumber(group), 5);
    return run && sum(run) >= 250_000_00 ? [lead("only-supplier-again", run, { count: distinct(run) })] : [];
  });
}

/** How many separate times: contracts that start within 60 days of the last one counted answer the same event. */
function occasions(contracts: Contract[]): number {
  let count = 0;
  let last = "";
  for (const start of contracts.map((c) => c.start).sort()) {
    if (last && daysBetween(last, start) < 60) continue;
    count += 1;
    last = start;
  }
  return count;
}

/** "Unforeseeable urgency", for the same supplier, at several separate times. */
function urgentAgain(contracts: Known[]): Lead[] {
  const groups = groupBy(contracts.filter((c) => c.reason === "h" && isNew(c)), (c) => `${c.buyer}|${c.orgId}`);
  return [...groups.values()].flatMap((group) => {
    const run = busiestYears(onePerNumber(group), 3, occasions);
    return run ? [lead("urgent-again", run, { count: distinct(run), occasions: occasions(run) })] : [];
  });
}

/** From this many suppliers with one end month, it is one programme of the department's, not a question about each supplier. */
const ONE_PROGRAMME = 5;

/** Given without competition because it was urgent, and planned from the start to run more than a year. */
function urgentLong(contracts: Known[]): Lead[] {
  const urgent = groupBy(contracts.filter((c) => c.reason === "h"), (c) => `${c.buyer}|${c.orgId}`);
  const long = [...urgent.values()].flatMap(onePerNumber).filter((c) => daysBetween(c.start, c.end) > 366 && c.cents >= 50_000_00);
  const facts = (group: Known[]) => ({ count: distinct(group), days: Math.max(...group.map((c) => daysBetween(c.start, c.end))) });
  const suppliers = (group: Known[]) => new Set(group.map((c) => c.orgId)).size;
  const programmes = [...groupBy(long, (c) => `${c.buyer}|${c.end.slice(0, 7)}`).values()].filter((group) => suppliers(group) >= ONE_PROGRAMME);
  const covered = new Set(programmes.flat().map((c) => c.id));
  const others = groupBy(long.filter((c) => !covered.has(c.id)), (c) => `${c.buyer}|${c.orgId}`);
  return [
    ...programmes.map((group) => lead("urgent-long", group, { ...facts(group), suppliers: suppliers(group) }, sum(group), null)),
    ...[...others.values()].map((group) => lead("urgent-long", group, facts(group))),
  ];
}

/**
 * A department whose contracts bunch just under $75,000. Counts those within $5,000 below the line
 * and within $5,000 above it, leaving out the round figures $70,000, $75,000 and $80,000, which
 * people pick because they are round. Tendered contracts over the line aren't in this file at all, so
 * even honest amounts would give somewhat fewer above it; the test allows 55 in 100 below. The counts
 * without "z" are kept beside it, because that is where missing tendered contracts matter most.
 */
function underTheLine(contracts: Contract[]): Lead[] {
  const leads: Lead[] = [];
  const near = contracts.filter((c) => c.cents > LINE - 5_000_00 && c.cents < LINE + 5_000_00 && c.cents !== LINE);
  const groups = groupBy(near, (c) => c.buyer);
  groups.set(EVERY_DEPARTMENT, near);
  for (const [buyer, group] of groups) {
    const below = group.filter((c) => c.cents < LINE);
    const above = group.length - below.length;
    if (group.length < 10) continue;
    const chance = binomialTail(below.length, group.length, 0.55);
    // Many departments are tested, so each has to clear a stricter bar (Bonferroni).
    if (chance * groups.size > 0.05) continue;
    leads.push({ ...lead("under-the-line", below, {
      below: below.length,
      above,
      belowListed: below.filter((c) => c.reason !== "z").length,
      aboveListed: group.filter((c) => c.cents > LINE && c.reason !== "z").length,
      chance: Number(chance.toPrecision(2)),
    }, -Math.log10(chance), null), buyer });
  }
  return leads;
}

/** Chance of `k` or more successes in `n` tries when each succeeds with probability `p`. */
export function binomialTail(k: number, n: number, p: number): number {
  let logChoose = 0;
  let total = 0;
  for (let i = 0; i <= n; i++) {
    if (i > 0) logChoose += Math.log(n - i + 1) - Math.log(i);
    if (i >= k) total += Math.exp(logChoose + i * Math.log(p) + (n - i) * Math.log(1 - p));
  }
  return Math.min(1, total);
}

/** How many a rule finds in shuffled records: the average, and the range nine rounds in ten fall in. */
export interface Luck {
  about: number;
  from: number;
  to: number;
}

/**
 * How many leads chance alone would give, for the rules where chance is a real rival explanation:
 * the vendors are dealt out again at random among each department's contracts of the same year,
 * so each vendor keeps its number of contracts but not which ones they are. A rule that finds as
 * much in shuffled records as in the real ones is finding coincidences, and the screens say so: "only
 * one supplier", five times over, does little better than luck. (A "two vendors at one
 * address" rule was tried on 2026-12-23 and dropped: most hits were one company under two names.)
 *
 * The other rules state a fact about the records ("the province marked this z", "it grew
 * fourfold"), which can't be a coincidence, though it can still have a good reason, and
 * under-the-line carries its own test.
 */
export function byChance(all: Contract[], options: Options, rounds = 100): Partial<Record<RuleId, Luck>> {
  const random = seeded(23);
  const rules: RuleId[] = ["split", "only-supplier-again", "urgent-again"];
  const counts = new Map(rules.map((rule) => [rule, [] as number[]]));
  for (let round = 0; round < rounds; round++) {
    const dealt = [...groupBy(all, (c) => `${c.buyer}|${c.year}|${c.humanServices}`).values()].flatMap((group) => {
      const vendors = shuffle(group.map(({ orgId, vendor }) => ({ orgId, vendor })), random);
      return group.map((c, i) => ({ ...c, ...vendors[i] }));
    });
    const found = findLeads(dealt, options);
    for (const [rule, list] of counts) list.push(found.filter((l) => l.rule === rule).length);
  }
  return Object.fromEntries(
    [...counts].map(([rule, list]) => {
      list.sort((a, b) => a - b);
      const at = (share: number) => list[Math.round(share * (list.length - 1))];
      return [rule, { about: Math.round(list.reduce((a, b) => a + b, 0) / list.length), from: at(0.05), to: at(0.95) }];
    }),
  );
}
