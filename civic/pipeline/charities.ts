import { existsSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";

import { CHARITY_YEARS } from "../lib/charities/files.ts";
import { type CharityName, type Gift, type Return, charityNumber, readCharity, readGift, readReturn, readSite, sharesName } from "../lib/charities/read.ts";
import { readCsvGz } from "../lib/money/csv.ts";
import { displayName, nameParts } from "../lib/money/names.ts";
import { withoutAddress } from "../lib/money/private.ts";

export interface CharityCounts {
  /** Charities in Alberta, by their latest return. */
  alberta: number;
  returns: number;
  /** Charities with at least one return here. A few are only in the lists of names. */
  filed: number;
  gifts: number;
  /** Alberta charities put beside an organisation in the money records. */
  matched: number;
  /** National ones that are too. */
  matchedElsewhere: number;
  /** Several charities share the name and the town doesn't settle it, so none was picked. */
  unsettled: number;
  from: number | null;
  to: number | null;
}

interface Options {
  db: DatabaseSync;
  /** The path of a source's file. */
  file: (id: string) => string;
  /** Organisations in the money records with exactly this name. */
  goingBy: (name: string) => number[];
  cityOf: (orgId: number) => string | null;
  isPublicBody: (name: string) => boolean;
  /** A name typed on a form with no charity number beside it, as it may be shown. Null when it could be a person's. */
  typedName: (name: string) => string | null;
  /** Is this whole name a person's? A few charities are registered under one. */
  isPerson: (name: string) => boolean;
}

/** A gift with who it is to settled, as far as it can be. */
interface StoredGift extends Gift {
  /** Found by its name, because the number was missing or can't be right. */
  byName: boolean;
  /** The charity the form names, when the number it gives is another's. */
  named: string | null;
  /** The most the giver's own return says it gave or spent, when this gift is far larger. */
  paidOut: number | null;
  /** The form gives the giver's own number, and the name settles nothing. */
  ownNumber: boolean;
}

const PROVINCES: Record<string, string> = { BC: "British Columbia", SK: "Saskatchewan", MB: "Manitoba", ON: "Ontario|Ontarien", QC: "Quebec", NB: "New Brunswick", NS: "Nova Scotia", PE: "Prince Edward Island", NL: "Newfoundland", YT: "Yukon", NT: "Northwest Territories", NU: "Nunavut" };
/** "Toronto Metropolitan University", "Wounded Warriors Canada": the name says it isn't a local body with a common name. */
const saysWhere = (c: CharityName) => new RegExp(`\\b(?:Canad(?:a|ian|ien|ienne)|National|University|${[PROVINCES[c.province], c.city.replace(/[^A-Za-z .-]/g, "").replace(/[.-]/g, ".")].filter(Boolean).join("|")})\\b`, "i").test(c.name);

/** "HIGH RIVER" and "High River" are typed both ways. */
export const townName = (city: string) => (city === city.toUpperCase() ? city.toLowerCase().replace(/(?<![\p{L}'’])\p{L}/gu, (l) => l.toUpperCase()) : city);

const root = (bn: string) => bn.slice(0, 9);
const sameTown = (a: string | null, b: string) => a !== null && a.toUpperCase() === b.toUpperCase();

/** Churches and other houses of worship. "Strathcona County Evangelical Free Church" isn't a county's. */
const RELIGIOUS = /^00[3-9]\d$/;
/** A town's own library, not the society of its friends. */
const LIBRARY = /\b(?:(?:public|municipal|intermunicipal|regional) library|library (?:board|system))\b/i;
const NOT_THE_LIBRARY = /\b(?:friends|champions|guild|foundation|association|society)\b/i;

/** Each charity's returns, oldest first. */
function byCharity(returns: Return[]): Return[][] {
  const years = new Map<string, Return[]>();
  for (const r of returns) (years.get(r.bn) ?? years.set(r.bn, []).get(r.bn)!).push(r);
  return [...years.values()].map((list) => list.sort((a, b) => a.ended.localeCompare(b.ended)));
}

/**
 * Returns that look as if they were written in thousands of dollars: between one year and the next,
 * income, spending and property all jump about a thousand times, and the small side has a run of years
 * like it. Compared with the year beside it, never the largest, or a charity that started small or is
 * winding down looks the same. Shown as filed, and said.
 */
export function inThousands(returns: Return[]): Set<Return> {
  const lines = ["revenue", "spent", "assets"] as const;
  const jumps = (small: Return, large: Return) => lines.every((line) => (large[line] ?? 0) >= 100_000_000 && (small[line] ?? 0) > 0 && large[line]! / small[line]! > 500 && large[line]! / small[line]! < 2_000);
  const alike = (r: Return, large: Return) => lines.every((line) => r[line] === null || r[line]! < large[line]! / 100);
  const found = new Set<Return>();
  for (const years of byCharity(returns)) {
    for (let i = 0; i + 1 < years.length; i++) {
      if (jumps(years[i], years[i + 1])) for (let j = i; j >= 0 && alike(years[j], years[i + 1]); j--) found.add(years[j]);
      if (jumps(years[i + 1], years[i])) for (let j = i + 1; j < years.length && alike(years[j], years[i]); j++) found.add(years[j]);
    }
  }
  return found;
}

/**
 * Figures far above the charity's other years that nothing else in its return bears out, which is what
 * a slipped decimal or a wrong box looks like. A real windfall is spent, shows up in what it owns, pays
 * off a debt or comes from selling a building, so income counts only when none of those moved with it.
 * Property counts when it jumps and falls back, or jumps in the newest year, by far more than came in.
 * Shown as filed, and said.
 */
export function tooHigh(returns: Return[]): Map<Return, "revenue" | "assets"> {
  const found = new Map<Return, "revenue" | "assets">();
  for (const years of byCharity(returns)) {
    years.forEach((r, i) => {
      const [before, after] = [years[i - 1], years[i + 1]];
      if (!before) return;
      const rise = r.assets === null || before.assets === null ? null : Math.max(0, r.assets - before.assets);
      if (r.assets && before.assets && r.assets > 10 * before.assets && (!after || (after.assets !== null && r.assets > 10 * after.assets)) && r.revenue !== null && rise! > 5 * r.revenue && r.assets >= TYPED_WRONG) found.set(r, "assets");
      if (r.revenue && before.revenue && r.revenue >= TYPED_WRONG && r.revenue > 5 * before.revenue && r.spent !== null && rise !== null && r.spent + rise < r.revenue / 5 && fell(before.assets, r.assets) < r.revenue / 5 && fell(before.debts, r.debts) < r.revenue / 5) found.set(r, "revenue");
    });
  }
  return found;
}
const fell = (from: number | null, to: number | null) => (from ?? 0) - (to ?? 0);
/** Below $1 million a figure like that doesn't change what anyone would conclude. */
const TYPED_WRONG = 100_000_000;

/**
 * Some returns hold part of their gift list twice. When a list adds up to more than the return says it
 * gave, and leaving out exact repeats brings the two together, the repeats go. Otherwise they stay:
 * two equal gifts to one charity can be real.
 */
export function withoutRepeats(gifts: Gift[], reported: number): Gift[] {
  const sum = (list: Gift[]) => list.reduce((all, g) => all + g.cents, 0);
  if (reported <= 0 || sum(gifts) <= reported * 1.02) return gifts;
  const once = [...new Map(gifts.map((g) => [JSON.stringify([g.to, g.toName, g.cents, g.goods]), g])).values()];
  return Math.abs(sum(once) - reported) <= reported * 0.02 ? once : gifts;
}

/** Words any charity's name can have. Two names that share only these are two bodies. */
const ANY_CHARITY = new Set("THE OF AND FOR IN AT A LA LE DE DES DU ET SOCIETY ASSOCIATION FOUNDATION FUND TRUST CHARITY CHARITABLE CLUB CHURCH COMMUNITY CENTRE CENTER CANADA CANADIAN ALBERTA NATIONAL INC LTD CORP".split(" "));
const tellingWords = (name: string) => nameParts(name).key.split(" ").filter((w) => w.length > 2 && !ANY_CHARITY.has(w));

/** A part of a larger body, by its name: it is on the register under the body's name, and isn't the body. */
const A_PART = /\b(?:library|cemetery|region|branch|chapter)\b/gi;
const isPartOf = (name: string, legal: string) => (name.match(A_PART) ?? []).some((word) => !new RegExp(`\\b${word}\\b`, "i").test(legal));

/**
 * Loads every year of the charity files: each Alberta charity's returns, and every gift with an
 * Alberta charity at either end. A charity from elsewhere is kept in full only when it is, by name,
 * an organisation Alberta paid.
 */
export function loadCharities({ db, file, goingBy, cityOf, isPublicBody, typedName, isPerson }: Options): CharityCounts {
  const years = CHARITY_YEARS.filter((year) => existsSync(file(`ca-charity-names-${year}`))).sort();
  const latest = new Map<string, CharityName & { first: number; last: number }>();
  /** Every telling word a body has had in any of its names, so a gift under an old name isn't taken for a mistake. */
  const wordsOf = new Map<string, Set<string>>();
  for (const year of years) {
    for (const row of readCsvGz(file(`ca-charity-names-${year}`))) {
      const c = readCharity(row);
      if (!c) continue;
      latest.set(c.bn, { ...c, first: latest.get(c.bn)?.first ?? year, last: year });
      const words = wordsOf.get(root(c.bn)) ?? wordsOf.set(root(c.bn), new Set()).get(root(c.bn))!;
      for (const word of [...tellingWords(c.name), ...tellingWords(c.legal)]) words.add(word);
    }
  }
  const byKey = new Map<string, Set<string>>();
  const branchesOf = new Map<string, string[]>();
  for (const c of latest.values()) {
    const key = nameParts(c.name).key;
    (byKey.get(key) ?? byKey.set(key, new Set()).get(key)!).add(root(c.bn));
    branchesOf.set(root(c.bn), [...(branchesOf.get(root(c.bn)) ?? []), c.bn].sort());
  }

  // --- which of our organisations each one is -------------------------------------------------------
  const candidates = new Map<number, CharityName[]>();
  for (const c of latest.values()) {
    // A branch is registered under its parent's name, which would put a parish on its diocese's page. So is a town's library.
    const names = c.bn.endsWith("0001") && c.province === "AB" && !isPartOf(c.name, c.legal) ? [c.name, c.legal] : [c.name];
    const orgs = new Set(names.flatMap((name) => (name ? goingBy(name) : [])));
    if (orgs.size === 1) for (const id of orgs) candidates.set(id, [...(candidates.get(id) ?? []), c]);
  }
  const orgOf = new Map<string, number>();
  const counts: CharityCounts = { alberta: 0, returns: 0, filed: 0, gifts: 0, matched: 0, matchedElsewhere: 0, unsettled: 0, from: years[0] ?? null, to: years.at(-1) ?? null };
  for (const [id, all] of candidates) {
    const here = all.filter((c) => c.province === "AB");
    const bodies = (list: CharityName[]) => new Set(list.map((c) => root(c.bn))).size;
    let chosen = here;
    // Nine Alberta churches are called Trinity Lutheran. Only the town can say which one was paid.
    if (bodies(here) > 1) chosen = here.filter((c) => sameTown(cityOf(id), c.city));
    // From elsewhere, a name alone proves less: Calgary has a Columbia College too. It must be the only one in Canada, and the town or the name itself must say so.
    if (here.length === 0) chosen = all.filter((c) => byKey.get(nameParts(c.name).key)?.size === 1 && (cityOf(id) ? sameTown(cityOf(id), c.city) : saysWhere(c)));
    if (bodies(chosen) !== 1) counts.unsettled += 1;
    else for (const c of chosen) orgOf.set(c.bn, id);
  }
  const publicBody = (c: CharityName) => !RELIGIOUS.test(c.category) && (isPublicBody(c.name) || isPublicBody(c.legal) || (LIBRARY.test(c.name) && !NOT_THE_LIBRARY.test(c.name)));
  const kept = new Set([...latest.values()].filter((c) => c.province === "AB" || orgOf.has(c.bn)).map((c) => c.bn));

  // --- their money, and gifts from one to another, a year at a time -------------------------------------
  const returns = new Map<string, Return>();
  const gifts = new Map<string, StoredGift>();
  const parties = new Set<string>();
  /** How many lines each giver's lists held twice. */
  const repeats = new Map<string, number>();
  for (const year of years) {
    /** What every charity's return says it gave and paid out, wherever it is: its own gift list is checked against that. */
    const said = new Map<string, { gifts: number; spent: number | null }>();
    if (existsSync(file(`ca-charity-money-${year}`))) {
      for (const row of readCsvGz(file(`ca-charity-money-${year}`))) {
        const r = readReturn(row);
        if (!r) continue;
        said.set(`${r.bn}|${r.ended}`, { gifts: r.gifts, spent: r.spent });
        if (kept.has(r.bn)) returns.set(`${r.bn}|${r.ended}`, r);
      }
    }
    if (!existsSync(file(`ca-charity-gifts-${year}`))) continue;
    const lists = new Map<string, Gift[]>();
    for (const row of readCsvGz(file(`ca-charity-gifts-${year}`))) {
      const g = readGift(row);
      if (g && (g.cents !== 0 || g.toName || g.to)) (lists.get(`${g.from}|${g.ended}`) ?? lists.set(`${g.from}|${g.ended}`, []).get(`${g.from}|${g.ended}`)!).push(g);
    }
    for (const [id, all] of lists) {
      const own = said.get(id);
      const list = withoutRepeats(all, own?.gifts ?? 0);
      if (list.length < all.length) repeats.set(all[0].from, (repeats.get(all[0].from) ?? 0) + all.length - list.length);
      for (const g of list) {
        const found = receiver(g);
        const ends = [g.from, found.to, found.named].filter((bn): bn is string => bn !== null);
        if (!ends.some((bn) => kept.has(bn))) continue;
        for (const bn of ends) parties.add(bn);
        // Gifts are part of what a charity pays out, so one far larger than all of that is a mistake somewhere
        // on the form. One only a little larger can be real: goods aren't always counted as spending.
        const most = Math.max(own?.spent ?? 0, own?.gifts ?? 0);
        const paidOut = most > 0 && g.cents > most * 1.5 ? most : null;
        const key = [g.from, found.to ?? (g.sentApart ? "(list)" : nameParts(g.toName).key), g.year, found.named, paidOut].join("|");
        const before = gifts.get(key);
        gifts.set(key, before ? { ...before, cents: before.cents + g.cents, goods: before.goods + g.goods, related: before.related || g.related } : { ...g, ...found, paidOut });
      }
    }
  }

  /** Who a line on a gift list is to. The number decides, unless it can't be right. */
  function receiver(g: Gift): { to: string | null; byName: boolean; named: string | null; ownNumber: boolean } {
    const ownNumber = g.to === g.from;
    const number = ownNumber ? null : g.to;
    const same = g.toName ? byKey.get(nameParts(g.toName).key) : undefined;
    const body = same?.size === 1 ? [...same][0] : null;
    const first = body && (branchesOf.get(body)!.find((b) => b.endsWith("0001")) ?? branchesOf.get(body)![0]);
    // "Campus Food Bank, Edmonton, AB" isn't the only one with that name when that one is in St. John's.
    const only = first && first !== g.from && (!g.toProvince || g.toProvince === latest.get(first)!.province) ? first : null;
    // No number, one no charity has, or the giver's own: go by the name, when only one charity has that.
    if (!number || !branchesOf.has(root(number))) return { to: only ?? number, byName: only !== null, named: null, ownNumber: ownNumber && only === null };
    // The number is one charity's and the name another's. Nobody can say which was meant, so both are kept.
    const theirs = wordsOf.get(root(number))!;
    const named = only && root(only) !== root(number) && tellingWords(g.toName).length > 0 && !tellingWords(g.toName).some((w) => theirs.has(w)) ? only : null;
    if (latest.has(number)) return { to: number, byName: false, named, ownNumber: false };
    // A branch that has since closed, or a slip of the pen: the same body's branch of that name, or its first.
    const branches = branchesOf.get(root(number))!;
    const branch = branches.find((b) => nameParts(latest.get(b)!.name).key === nameParts(g.toName).key) ?? branches.find((b) => b.endsWith("0001")) ?? number;
    return branch === g.from ? { to: only, byName: only !== null, named: null, ownNumber: only === null } : { to: branch, byName: false, named, ownNumber: false };
  }

  // --- written down -------------------------------------------------------------------------------------
  // A site several bodies gave is a church network's or a platform's, not one charity's own.
  const sites = new Map<string, string>();
  const givenBy = new Map<string, Set<string>>();
  if (existsSync(file("ca-charity-sites"))) {
    for (const row of readCsvGz(file("ca-charity-sites"))) {
      const s = readSite(row);
      if (!s) continue;
      if (!sites.has(s.bn)) sites.set(s.bn, s.site);
      (givenBy.get(s.site) ?? givenBy.set(s.site, new Set()).get(s.site)!).add(root(s.bn));
    }
  }
  const siteOf = (bn: string, names: string[]) => {
    const site = sites.get(bn);
    return site && givenBy.get(site)?.size === 1 && sharesName(site, names) ? site : null;
  };
  const insertCharity = db.prepare(`INSERT INTO charity VALUES (${"?, ".repeat(13)}?)`);
  const shown = (name: string) => displayName(withoutAddress(name) || name);
  for (const c of latest.values()) {
    if (!kept.has(c.bn) && !parties.has(c.bn)) continue;
    const parent = c.legal && nameParts(c.legal).key !== nameParts(c.name).key && !isPerson(c.legal) ? shown(c.legal) : null;
    insertCharity.run(c.bn, orgOf.get(c.bn) ?? null, shown(c.name), parent, c.designation, c.category, c.city ? townName(c.city) : null, c.province, Number(kept.has(c.bn)), Number(publicBody(c)), c.first, c.last, siteOf(c.bn, [c.name, c.legal ?? ""]), repeats.get(c.bn) ?? 0);
    if (c.province === "AB") {
      counts.alberta += 1;
      if (orgOf.has(c.bn)) counts.matched += 1;
    } else if (orgOf.has(c.bn)) counts.matchedElsewhere += 1;
  }
  const insertReturn = db.prepare(`INSERT INTO charity_year VALUES (${"?, ".repeat(21)}?)`);
  const small = inThousands([...returns.values()]);
  const high = tooHigh([...returns.values()]);
  for (const r of returns.values()) {
    insertReturn.run(r.bn, r.ended, Number(r.ended.slice(0, 4)), r.revenue, r.federal, r.provincial, r.municipal, r.government, r.charities, r.receipted, r.spent, r.programs, r.management, r.fundraising, r.gifts, r.grants, r.otherSpending, r.pay, r.assets, r.debts, Number(small.has(r)), high.get(r) ?? null);
    counts.returns += 1;
  }
  counts.filed = new Set([...returns.values()].map((r) => r.bn)).size;
  const insertGift = db.prepare(`INSERT INTO gift VALUES (${"?, ".repeat(11)}?)`);
  for (const g of gifts.values()) {
    // Most who get a gift have a number. Where the form gives only a name, it could be anybody's.
    const known = g.to !== null && latest.has(g.to);
    const typed = !known && g.toName ? typedName(g.toName) : null;
    const name = typed && shown(typed);
    insertGift.run(g.from, g.to, name, g.year, g.cents, g.goods, Number(g.related), Number(g.byName), g.named, g.paidOut, Number(g.ownNumber), known || name ? null : g.toName ? "person" : g.sentApart ? "list" : "nobody");
    counts.gifts += 1;
  }
  return counts;
}
