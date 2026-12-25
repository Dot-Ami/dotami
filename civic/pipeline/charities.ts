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
  /** May a name typed on a form, with no charity number beside it, be shown? */
  mayShow: (name: string) => boolean;
}

const PROVINCES: Record<string, string> = { BC: "British Columbia", SK: "Saskatchewan", MB: "Manitoba", ON: "Ontario|Ontarien", QC: "Quebec", NB: "New Brunswick", NS: "Nova Scotia", PE: "Prince Edward Island", NL: "Newfoundland", YT: "Yukon", NT: "Northwest Territories", NU: "Nunavut" };
/** "Toronto Metropolitan University", "Wounded Warriors Canada": the name says it isn't a local body with a common name. */
const saysWhere = (c: CharityName) => new RegExp(`\\b(?:Canad(?:a|ian|ien|ienne)|National|University|${[PROVINCES[c.province], c.city.replace(/[^A-Za-z .-]/g, "").replace(/[.-]/g, ".")].filter(Boolean).join("|")})\\b`, "i").test(c.name);

/** "HIGH RIVER" and "High River" are typed both ways. */
const townName = (city: string) => (city === city.toUpperCase() ? city.toLowerCase().replace(/(?<![\p{L}'’])\p{L}/gu, (l) => l.toUpperCase()) : city);

const root = (bn: string) => bn.slice(0, 9);
const sameTown = (a: string | null, b: string) => a !== null && a.toUpperCase() === b.toUpperCase();

/** Churches and other houses of worship. "Strathcona County Evangelical Free Church" isn't a county's. */
const RELIGIOUS = /^00[3-9]\d$/;
/** A town's own library, not the society of its friends. */
const LIBRARY = /\b(?:(?:public|municipal|intermunicipal|regional) library|library (?:board|system))\b/i;
const NOT_THE_LIBRARY = /\b(?:friends|champions|guild|foundation|association|society)\b/i;

/**
 * Returns that look as if they were written in thousands of dollars: income, spending and property
 * are all about a thousand times smaller than the charity's largest year. Shown as filed, and said.
 */
export function inThousands(returns: Return[]): Set<Return> {
  const byCharity = new Map<string, Return[]>();
  for (const r of returns) byCharity.set(r.bn, [...(byCharity.get(r.bn) ?? []), r]);
  const found = new Set<Return>();
  for (const years of byCharity.values()) {
    const most = (["revenue", "spent", "assets"] as const).map((line) => [line, Math.max(0, ...years.map((r) => r[line] ?? 0))] as const);
    for (const r of years) if (most.every(([line, top]) => top >= 100_000_000 && (r[line] ?? 0) > 0 && top / r[line]! > 250 && top / r[line]! < 4_000)) found.add(r);
  }
  return found;
}

/**
 * Loads every year of the charity files: each Alberta charity's returns, and every gift with an
 * Alberta charity at either end. A charity from elsewhere is kept in full only when it is, by name,
 * an organisation Alberta paid.
 */
export function loadCharities({ db, file, goingBy, cityOf, isPublicBody, mayShow }: Options): CharityCounts {
  const years = CHARITY_YEARS.filter((year) => existsSync(file(`ca-charity-names-${year}`))).sort();
  const latest = new Map<string, CharityName & { first: number; last: number }>();
  for (const year of years) {
    for (const row of readCsvGz(file(`ca-charity-names-${year}`))) {
      const c = readCharity(row);
      if (c) latest.set(c.bn, { ...c, first: latest.get(c.bn)?.first ?? year, last: year });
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
    // A branch is registered under its parent's name, which would put a parish on its diocese's page.
    const names = c.bn.endsWith("0001") && c.province === "AB" ? [c.name, c.legal] : [c.name];
    const orgs = new Set(names.flatMap((name) => (name ? goingBy(name) : [])));
    if (orgs.size === 1) for (const id of orgs) candidates.set(id, [...(candidates.get(id) ?? []), c]);
  }
  const orgOf = new Map<string, number>();
  const counts: CharityCounts = { alberta: 0, returns: 0, gifts: 0, matched: 0, matchedElsewhere: 0, unsettled: 0, from: years[0] ?? null, to: years.at(-1) ?? null };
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

  // --- their money ------------------------------------------------------------------------------------
  const returns = new Map<string, Return>();
  for (const year of years) {
    if (!existsSync(file(`ca-charity-money-${year}`))) continue;
    for (const row of readCsvGz(file(`ca-charity-money-${year}`))) {
      const bn = charityNumber(row.BN ?? "");
      if (!bn || !kept.has(bn)) continue;
      const r = readReturn(row);
      if (r) returns.set(`${bn}|${r.ended}`, r);
    }
  }

  // --- gifts from one to another ------------------------------------------------------------------------
  const gifts = new Map<string, Gift & { byName: boolean }>();
  const parties = new Set<string>();
  for (const year of years) {
    if (!existsSync(file(`ca-charity-gifts-${year}`))) continue;
    for (const row of readCsvGz(file(`ca-charity-gifts-${year}`))) {
      const g = readGift(row);
      if (!g || g.cents === 0) continue;
      let byName = false;
      // No number, or one no charity has: go by the name, when only one charity has that.
      if (g.toName && (!g.to || !branchesOf.has(root(g.to)))) {
        const same = byKey.get(nameParts(g.toName).key);
        const only = same?.size === 1 ? `${[...same][0]}RR0001` : null;
        // "Campus Food Bank, Edmonton, AB" isn't the only one with that name when that one is in St. John's.
        const where = only && latest.get(branchesOf.has(root(only)) ? (branchesOf.get(root(only))!.find((b) => b === only) ?? branchesOf.get(root(only))![0]) : only)?.province;
        if (only && (!g.toProvince || !where || g.toProvince === where)) [g.to, byName] = [only, true];
      }
      if (!kept.has(g.from) && !(g.to && kept.has(g.to))) continue;
      if (g.to && !latest.has(g.to)) {
        // A branch that has since closed, or a slip of the pen: the same body's branch of that name, or its first.
        const branches = branchesOf.get(root(g.to)) ?? [];
        g.to = branches.find((b) => nameParts(latest.get(b)!.name).key === nameParts(g.toName).key) ?? branches.find((b) => b.endsWith("0001")) ?? g.to;
      }
      parties.add(g.from);
      if (g.to) parties.add(g.to);
      const id = `${g.from}|${g.to ?? (g.sentApart ? "(list)" : nameParts(g.toName).key)}|${g.year}`;
      const before = gifts.get(id);
      gifts.set(id, before ? { ...before, cents: before.cents + g.cents, goods: before.goods + g.goods, related: before.related || g.related } : { ...g, byName });
    }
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
  const insertCharity = db.prepare("INSERT INTO charity VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const shown = (name: string) => displayName(withoutAddress(name) || name);
  for (const c of latest.values()) {
    if (!kept.has(c.bn) && !parties.has(c.bn)) continue;
    const parent = c.legal && nameParts(c.legal).key !== nameParts(c.name).key ? shown(c.legal) : null;
    insertCharity.run(c.bn, orgOf.get(c.bn) ?? null, shown(c.name), parent, c.designation, c.category, c.city ? townName(c.city) : null, c.province, Number(kept.has(c.bn)), Number(publicBody(c)), c.first, c.last, siteOf(c.bn, [c.name, c.legal ?? ""]));
    if (c.province === "AB") {
      counts.alberta += 1;
      if (orgOf.has(c.bn)) counts.matched += 1;
    } else if (orgOf.has(c.bn)) counts.matchedElsewhere += 1;
  }
  const insertReturn = db.prepare("INSERT INTO charity_year VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const small = inThousands([...returns.values()]);
  for (const r of returns.values()) {
    insertReturn.run(r.bn, r.ended, Number(r.ended.slice(0, 4)), r.revenue, r.federal, r.provincial, r.municipal, r.government, r.charities, r.receipted, r.spent, r.programs, r.management, r.fundraising, r.gifts, r.pay, r.assets, r.debts, Number(small.has(r)));
    counts.returns += 1;
  }
  const insertGift = db.prepare("INSERT INTO gift VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const g of gifts.values()) {
    // Most who get a gift have a number. Where the form gives only a name, it could be anybody's.
    const known = g.to !== null && latest.has(g.to);
    const name = !known && g.toName && mayShow(g.toName) ? shown(g.toName) : null;
    insertGift.run(g.from, g.to, name, g.year, g.cents, g.goods, Number(g.related), Number(g.byName), known || name ? null : g.toName ? "person" : g.sentApart ? "list" : "nobody");
    counts.gifts += 1;
  }
  return counts;
}
