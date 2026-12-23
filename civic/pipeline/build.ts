import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { CsvParser, cents, isoDate, readCsv } from "../lib/money/csv.ts";
import { DB_FILE, INDEXES, SCHEMA } from "../lib/money/db.ts";
import { ASK_AT, JOIN_AT, MatchModel, WordWeights, candidatePairs, compare, jaroWinkler, join, named, separateBodies, type Named } from "../lib/money/match.ts";
import { SOUND_GRANTS } from "../lib/money/known-issues.ts";
import { displayName, nameParts, postalCode } from "../lib/money/names.ts";
import { KindModel, PEOPLE_PROGRAM, hasLegalForm, namedAfterPerson, saysOrganisation, seeded, shuffle, withoutPerson, type Labelled } from "../lib/money/recipient-kind.ts";
import { byChance, findLeads, type Contract } from "../lib/money/leads.ts";
import { SOURCES } from "../lib/money/sources.ts";

/**
 * Builds data/alberta.db from the files in data/raw/. Reads every file twice: once to learn which
 * names are organisations and which spellings belong together, once to store the money.
 *
 * Private people never reach the database. A name is dropped the moment it is judged not to be an
 * organisation's, or when an organisation received less than NAME_FLOOR in all; the payment still
 * counts, by program and year. data/quality.json records how well both models did on names held
 * back from training, and the build stops if the first one lets too many people through.
 */

/** Below this an organisation is counted, not named. The government's own floor for naming a contract. */
export const NAME_FLOOR = 10_000_00;
/** A business this small that carries its owner's name is, in practice, that person. */
const SMALL_BUSINESS = 1_000_000_00;
/** The model must be this sure before a name it alone vouches for is kept. */
const KEEP_AT = 0.95;
/** The build stops if more than this share of held-out people would be named. */
const WORST_LEAK = 0.002;
/** Too few names to learn from (the tests' small files): only the word rules decide. */
const ENOUGH_TO_LEARN = 2000;

const PUBLIC_BODY =
  /\b(?:SCHOOL (?:DIVISION|DISTRICT|AUTHORITY)|SCHOOL JURISDICTION|REGIONAL DIVISION|UNIVERSITY|COLLEGE|POLYTECHNIC|TOWN OF|CITY OF|VILLAGE OF|COUNTY|MUNICIPAL DISTRICT|M D OF|MD OF|REGIONAL MUNICIPALITY|SPECIAL AREAS|HEALTH SERVICES|HEALTH AUTHORITY|RECEIVER GENERAL|R C M P|RCMP|GOVERNMENT OF|MINISTER OF|FIRST NATION|CREE NATION|METIS SETTLEMENT|TRIBE|INSTITUTE OF TECHNOLOGY|CATHOLIC SEPARATE|CATHOLIC SCHOOLS|FRANCOPHONE EDUCATION|CONSEIL SCOLAIRE|AGRICULTURE FINANCIAL SERVICES|CALGARY HOUSING COMPANY|CIVIDA|HORSE RACING ALBERTA|FNDF|FIRST NATIONS DEVELOPMENT|METIS NATION|(?:TSUU T ?INA|STONEY NAKODA|SIKSIKA|PIIKANI|ENOCH|ERMINESKIN|SAMSON|MONTANA) NATION|CHARTER ACADEMY|HOUSING AUTHORITY|FOUNDATION FOR THE ARTS|LAW ENFORCEMENT RESPONSE|SOCIAL HOUSING CORPORATION|RECOVERY ALBERTA|ACUTE CARE ALBERTA|PRIMARY CARE ALBERTA|ASSISTED LIVING ALBERTA|ALBERTA INNOVATES|TRAVEL ALBERTA|ALBERTA BLUE CROSS)\b/;

/** A doctor's or lawyer's own corporation is one person, however much passes through it. */
const ONE_PROFESSIONAL = /\bprof(?:essional)?\.? corp/i;

type Row = Record<string, string>;
interface NameInfo {
  raw: string;
  peoplePayments: number;
  otherPayments: number;
  cents: number;
  /** Money that moved either way. A payment and its reversal net to nothing but are still worth naming. */
  moved: number;
  contracts: number;
  postal: Set<string>;
  city: Set<string>;
  records: number;
}

const clean = (raw: string | undefined) => (raw ?? "").replace(/\s+/g, " ").trim();
const nameKey = (raw: string) => clean(raw).toUpperCase();

/** "2026 - 2027", "2015" → the year the fiscal year starts (April 1). */
export function fiscalYear(value: string): number | null {
  const match = /(\d{4})/.exec(value);
  return match ? Number(match[1]) : null;
}

const SMALL = new Set(["AND", "OF", "THE", "FOR", "IN", "TO"]);
/** "ADVANCED EDUCATION" → "Advanced Education", so one ministry isn't listed twice for its capitals. */
export function ministryName(raw: string): string {
  return clean(raw)
    .replace(/&/g, "and")
    .toLowerCase()
    .replace(/[a-z][a-z'’]*/g, (word, at) => (at > 0 && SMALL.has(word.toUpperCase()) ? word : word[0].toUpperCase() + word.slice(1)));
}

/**
 * "ACS238035(a)", "CV2016-012 (A)", "ACS264533(a) CW2251440", "037488a", "C11151/Amend 1" → the
 * contract being amended, and that this row is an amendment. The province's page describes only
 * "(a)", but Health, Service Alberta and Technology write a bare "a" after the number.
 */
export function contractNumber(raw: string): { base: string | null; amendment: boolean } {
  const mark = /\(\s*[a-z](?:-?\d+)?\s*\)|(?<=\d)\s?a$|\/?\s*amend(?:ment)?\.?\s*\d*\s*$/i;
  const trimmed = clean(raw);
  const at = trimmed.search(mark);
  const base = (at > 0 ? trimmed.slice(0, at) : trimmed).toUpperCase().replace(/[^A-Z0-9]/g, "");
  // "N/A", "Standing Offer" and "TBD" stand in for a number and would tie unrelated contracts together.
  return { base: /\d{3}/.test(base) && base.length >= 5 ? base : null, amendment: at > 0 };
}

/**
 * "ASB00100_01", "LGS01862-02", "F17-051-A02": the same vendor's earlier number with a counter on
 * the end. The province doesn't say what these are, so they are neither counted as new contracts
 * nor added to the first one as if they were amendments.
 */
export function followsOn(number: string, others: ReadonlySet<string>): boolean {
  const parent = /^(.{5,}?)[-_ ][AR]?\d{1,2}[A-Z]?$/.exec(number.trim().toUpperCase())?.[1];
  return parent !== undefined && /\d{3}/.test(parent) && others.has(parent);
}

export async function build({ raw, out, today = new Date().toISOString().slice(0, 10), log = console.log as (line: string) => void }: { raw: string; out: string; today?: string; log?: (line: string) => void }) {
  const file = (id: string) => path.join(raw, SOURCES.find((s) => s.id === id)!.file);
  const grantFiles = SOURCES.filter((s) => s.id.startsWith("ab-grants")).map((s) => ({ id: s.id, path: path.join(raw, s.file) })).filter((f) => existsSync(f.path));
  const soleFile = file("ab-sole-source");
  const federalFile = file("ca-contracts");

  // --- first reading: every name, and what it was paid for ---------------------------------------
  const names = new Map<string, NameInfo>();
  const see = (rawName: string, amount: number): NameInfo | null => {
    const key = nameKey(rawName);
    if (!key) return null;
    let info = names.get(key);
    if (!info) names.set(key, (info = { raw: clean(rawName), peoplePayments: 0, otherPayments: 0, cents: 0, moved: 0, contracts: 0, postal: new Set(), city: new Set(), records: 0 }));
    // Grants are printed in capitals; keep the better-written spelling when another file has one.
    if (isShouting(info.raw) && !isShouting(clean(rawName))) info.raw = clean(rawName);
    info.cents += amount;
    info.moved += Math.abs(amount);
    info.records += 1;
    return info;
  };
  let grantRows = 0;
  for (const { path: p } of grantFiles) {
    for await (const row of readCsv(p)) {
      const info = see(row.Recipient, cents(row.Amount ?? "") ?? 0);
      grantRows += 1;
      if (!info) continue;
      if (PEOPLE_PROGRAM.test((row.Program ?? "").toUpperCase())) info.peoplePayments += 1;
      else info.otherPayments += 1;
    }
  }
  const sole: Row[] = [];
  const sharedNumber = new Map<string, Set<string>>();
  for await (const row of readCsv(soleFile)) {
    sole.push(row);
    const info = see(row.vendor, cents(row.contractAmount) ?? 0);
    if (!info) continue;
    info.contracts += 1;
    const postal = postalCode(row.vendorPostalCode);
    if (postal) info.postal.add(postal);
    if (row.vendorCity) info.city.add(row.vendorCity.trim().toUpperCase());
    const { base } = contractNumber(row.contractNumber);
    if (base) (sharedNumber.get(base) ?? sharedNumber.set(base, new Set()).get(base)!).add(nameKey(row.vendor));
  }
  const federal: Row[] = [];
  if (existsSync(federalFile)) {
    for await (const row of readCsv(federalFile)) {
      federal.push(row);
      see(row.vendor_name, 0);
    }
    for (const contract of latestFederal(federal)) {
      const info = names.get(nameKey(contract.row.vendor_name));
      if (info) {
        info.cents += contract.cents;
        info.moved += Math.abs(contract.cents);
        info.contracts += 1;
      }
    }
  }
  log(`${grantRows.toLocaleString("en-CA")} grant payments, ${sole.length.toLocaleString("en-CA")} sole-source contracts, ${names.size.toLocaleString("en-CA")} distinct names`);

  // --- who is an organisation ----------------------------------------------------------------------
  const { model, quality: kindQuality } = learnKinds(names);
  const keep = new Set<string>();
  let withheldNames = 0;
  for (const [key, info] of names) {
    const byWords = saysOrganisation(info.raw);
    // Where every payment came from a program for private people, only the words can vouch for a name.
    const byModel = !byWords && model !== null && !(info.peoplePayments > 0 && info.otherPayments === 0) && model.probability(info.raw) >= KEEP_AT;
    if (!byWords && !byModel) withheldNames += 1;
    else keep.add(key);
  }

  // --- which spellings are one organisation -------------------------------------------------------
  const spellings: Named[] = [];
  const spellingKeys: string[] = [];
  for (const key of keep) {
    const info = names.get(key)!;
    // A spelling below the floor may still belong to an organisation above it, so all are compared.
    spellings.push(named(info.raw, info.postal, info.city, info.records));
    spellingKeys.push(key);
  }
  const weights = new WordWeights(spellings.map((s) => s.parts));
  const { model: matcher, quality: matchQuality } = learnMatches(spellings, spellingKeys, sharedNumber, weights);
  const joined = join(spellings, matcher, weights);

  // --- organisations, most money first --------------------------------------------------------------
  const groups = new Map<number, number[]>();
  joined.leader.forEach((leader, i) => (groups.get(leader) ?? groups.set(leader, []).get(leader)!).push(i));
  const total = (members: number[]) => members.reduce((sum, i) => sum + names.get(spellingKeys[i])!.cents, 0);
  const moved = (members: number[]) => members.reduce((sum, i) => sum + names.get(spellingKeys[i])!.moved, 0);
  const isNamed = (members: number[]) => moved(members) >= NAME_FLOOR || members.some((i) => names.get(spellingKeys[i])!.contracts > 0);
  const ranked = [...groups.entries()].filter(([, members]) => isNamed(members)).sort((a, b) => total(b[1]) - total(a[1]) || a[0] - b[0]);
  const orgOf = new Map<string, number>();
  const idOfSpelling = new Map<number, number>();

  const partial = `${out}.partial`;
  rmSync(partial, { force: true });
  const db = new DatabaseSync(partial);
  db.exec("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;");
  db.exec(SCHEMA);
  db.exec("BEGIN");
  const insertOrg = db.prepare("INSERT INTO org (id, name, slug, city, public_body, person_named) VALUES (?, ?, ?, ?, ?, ?)");
  const insertAlias = db.prepare("INSERT INTO alias (org_id, name, score, records) VALUES (?, ?, ?, ?)");
  const slugs = new Set<string>();
  ranked.forEach(([leader, members], position) => {
    const id = position + 1;
    // Shown under its best-written spelling: mixed case reads better than capitals and is more often complete.
    const shown = [...members].sort((a, b) => Number(isShouting(spellings[a].raw)) - Number(isShouting(spellings[b].raw)) || spellings[b].records - spellings[a].records)[0];
    // Some files cut long names off mid-word ("…Catholic Separate Scho"). Prefer a spelling that finishes the word.
    const cut = spellings[shown].raw.toUpperCase();
    const whole = cut.length < 30 ? undefined : members.find((i) => spellings[i].raw.length > cut.length && spellings[i].raw.toUpperCase().startsWith(cut) && /[A-Z]/i.test(spellings[i].raw[cut.length]));
    const name = displayName(withoutPerson(spellings[whole ?? shown].raw, model));
    const cities = new Map<string, number>();
    for (const i of members) for (const city of spellings[i].city) cities.set(city, (cities.get(city) ?? 0) + spellings[i].records);
    const city = [...cities.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    let slug = nameParts(name).key.toLowerCase().replace(/ /g, "-").slice(0, 70) || "organisation";
    if (slugs.has(slug)) slug = `${slug}-${id}`;
    slugs.add(slug);
    insertOrg.run(id, name, slug, city ? ministryName(city) : null, Number(members.some((i) => PUBLIC_BODY.test(` ${spellings[i].parts.words.join(" ")} ${spellings[i].raw.toUpperCase()} `))), Number(ONE_PROFESSIONAL.test(name) ? model === null || namedAfterPerson(name, model) : moved(members) < SMALL_BUSINESS && namedAfterPerson(name, model)));
    for (const i of members) {
      orgOf.set(spellingKeys[i], id);
      idOfSpelling.set(i, id);
      insertAlias.run(id, withoutPerson(spellings[i].raw, model), i === leader ? 1 : joined.score[i], spellings[i].records);
    }
  });
  const insertMaybe = db.prepare("INSERT INTO maybe_same (a, b, score) VALUES (?, ?, ?)");
  const maybeSeen = new Set<string>();
  for (const { a, b, score } of joined.maybe) {
    const [x, y] = [idOfSpelling.get(a), idOfSpelling.get(b)];
    if (!x || !y || x === y || maybeSeen.has(`${Math.min(x, y)}-${Math.max(x, y)}`)) continue;
    maybeSeen.add(`${Math.min(x, y)}-${Math.max(x, y)}`);
    insertMaybe.run(Math.min(x, y), Math.max(x, y), score);
  }

  // --- second reading: the money --------------------------------------------------------------------
  const contracts: Contract[] = [];
  const insertContract = db.prepare("INSERT INTO contract VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  let duplicates = 0;
  let unreadable = 0;
  const contractSeen = new Set<string>();
  const numbersOf = new Map<string, Set<string>>();
  for (const row of sole) {
    const key = `${ministryName(row.department)}|${nameKey(row.vendor)}`;
    (numbersOf.get(key) ?? numbersOf.set(key, new Set()).get(key)!).add(clean(row.contractNumber).toUpperCase());
  }
  sole.forEach((row, i) => {
    const start = isoDate(row.startDate);
    const end = isoDate(row.endDate);
    const amount = cents(row.contractAmount);
    const year = fiscalYear(row.fiscalYear);
    if (!start || !end || amount === null || year === null) {
      unreadable += 1;
      return;
    }
    // The same contract printed twice, every field alike, is one contract.
    const same = JSON.stringify([row.contractNumber, row.vendor, row.contractAmount, row.startDate, row.endDate, row.contractServices, row.department, row.fiscalYear]);
    if (contractSeen.has(same)) {
      duplicates += 1;
      return;
    }
    contractSeen.add(same);
    const { base, amendment } = contractNumber(row.contractNumber);
    const orgId = orgOf.get(nameKey(row.vendor)) ?? null;
    const contract: Contract = {
      id: contracts.length + 1,
      row: i + 2, // the row in the government's file, counting its heading as row 1
      number: clean(row.contractNumber),
      base,
      amendment,
      followOn: !amendment && followsOn(row.contractNumber, numbersOf.get(`${ministryName(row.department)}|${nameKey(row.vendor)}`)!),
      buyer: ministryName(row.department),
      orgId,
      vendor: orgId ? withoutPerson(clean(row.vendor), model) : null,
      city: orgId ? clean(row.vendorCity) || null : null,
      start,
      end,
      cents: amount,
      // What the work was can name the person who did it, so it goes with the name.
      services: orgId ? clean(row.contractServices) || null : null,
      reason: clean(row.permittedSituations).toLowerCase(),
      year,
      humanServices: row.special === "True",
    };
    contracts.push(contract);
    insertContract.run(contract.id, contract.row, contract.number, base, amendment ? 1 : contract.followOn ? 2 : 0, contract.buyer, orgId, contract.vendor, contract.city, start, end, amount, contract.services, contract.reason, year, Number(contract.humanServices));
  });

  const grants = new Map<string, { orgId: number; ministry: string; program: string; year: number; payments: number; cents: number; reversed: number; first: string | null; last: string | null }>();
  const people = new Map<string, { ministry: string; program: string; year: number; payments: number; cents: number }>();
  const unnamed: typeof people = new Map();
  const small = new Map<string, { ministry: string; program: string; year: number; payments: number; cents: number }>();
  const sums = { organisations: 0, unnamed: 0, people: 0, small: 0 };
  for (const { path: p } of grantFiles) {
    for await (const row of readCsv(p)) {
      const amount = cents(row.Amount ?? "");
      const year = fiscalYear(row.DisplayFiscalYear ?? "");
      if (amount === null || year === null) {
        unreadable += 1;
        continue;
      }
      const ministry = ministryName(row.Ministry);
      const program = clean(row.Program) || "Not stated";
      const key = nameKey(row.Recipient);
      const orgId = orgOf.get(key);
      if (!orgId) {
        // Some rows name nobody: pooled sums such as all doctors' billings. The government's choice, not our filter's.
        const kind = !key ? "unnamed" : keep.has(key) ? "small" : "people";
        const bucket = { unnamed, small, people }[kind];
        const id = `${ministry}|${program}|${year}`;
        const entry = bucket.get(id) ?? { ministry, program, year, payments: 0, cents: 0 };
        entry.payments += 1;
        entry.cents += amount;
        bucket.set(id, entry);
        sums[kind] += amount;
        continue;
      }
      const date = isoDate(row.PaymentDate ?? "");
      const id = `${orgId}|${ministry}|${program}|${year}`;
      const entry = grants.get(id) ?? { orgId, ministry, program, year, payments: 0, cents: 0, reversed: 0, first: null, last: null };
      entry.payments += 1;
      entry.cents += amount;
      if (amount < 0) entry.reversed += amount;
      if (date && (!entry.first || date < entry.first)) entry.first = date;
      if (date && (!entry.last || date > entry.last)) entry.last = date;
      grants.set(id, entry);
      sums.organisations += amount;
    }
  }
  const insertGrant = db.prepare("INSERT INTO grant_total VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const g of grants.values()) insertGrant.run(g.orgId, g.ministry, g.program, g.year, g.payments, g.cents, g.reversed, g.first, g.last);
  for (const [table, bucket] of [["people", people], ["small", small], ["unnamed", unnamed]] as const) {
    const insert = db.prepare(`INSERT INTO ${table} VALUES (?, ?, ?, ?, ?)`);
    for (const e of bucket.values()) insert.run(e.ministry, e.program, e.year, e.payments, e.cents);
  }

  const insertFederal = db.prepare("INSERT INTO federal VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  latestFederal(federal).forEach(({ row, cents: value, amendments }, i) => {
    const orgId = orgOf.get(nameKey(row.vendor_name)) ?? null;
    insertFederal.run(i + 1, orgId, clean(row.procurement_id) || null, clean(row.owner_org_title).split("|")[0].trim(), isoDate(row.contract_date), value, cents(row.original_value ?? ""), amendments, orgId ? clean(row.description_en) || null : null, clean(row.solicitation_procedure) || null, /^\d+$/.test(row.number_of_bids ?? "") ? Number(row.number_of_bids) : null);
  });

  const mlaFile = file("ab-mlas");
  if (existsSync(mlaFile)) {
    const insert = db.prepare("INSERT OR REPLACE INTO mla VALUES (?, ?, ?, ?, ?, ?)");
    const parser = new CsvParser();
    const records = [...parser.push(readFileSync(mlaFile, "utf8")), ...parser.end()];
    // Two lines about the file come before the heading, and two columns are both called "Phone Number".
    const heading = records.findIndex((r) => r[0] === "Constituency Number");
    const at = (name: string) => records[heading].indexOf(name);
    for (const r of records.slice(heading + 1)) {
      const field = (name: string) => clean(r[at(name)]) || null;
      if (field("Constituency Name") && field("MLA Last Name")) insert.run(field("Constituency Name"), `${field("MLA First Name")} ${field("MLA Last Name")}`, field("MLA Title"), field("Caucus"), field("Email"), field("Phone Number"));
    }
  }

  db.exec(INDEXES); // before the totals: adding up 20,000 organisations without them takes many minutes
  db.exec(`
    UPDATE org SET
      grants_cents = COALESCE((SELECT SUM(cents) FROM grant_total WHERE org_id = org.id AND ${SOUND_GRANTS}), 0),
      sole_cents = COALESCE((SELECT SUM(cents) FROM contract WHERE org_id = org.id), 0),
      sole_count = (SELECT COUNT(*) FROM contract WHERE org_id = org.id),
      federal_cents = COALESCE((SELECT SUM(cents) FROM federal WHERE org_id = org.id), 0);
  `);
  db.exec(`UPDATE org SET
      first_year = (SELECT MIN(y) FROM (SELECT MIN(year) y FROM grant_total WHERE org_id = org.id UNION ALL SELECT MIN(year) FROM contract WHERE org_id = org.id)),
      last_year = (SELECT MAX(y) FROM (SELECT MAX(year) y FROM grant_total WHERE org_id = org.id UNION ALL SELECT MAX(year) FROM contract WHERE org_id = org.id))`);

  // --- patterns worth a question --------------------------------------------------------------------
  const publicBodies = new Set((db.prepare("SELECT id FROM org WHERE public_body = 1").all() as { id: number }[]).map((o) => o.id));
  const leads = findLeads(contracts, { publicBodies });
  const insertLead = db.prepare("INSERT INTO lead VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const l of leads) insertLead.run(l.id, l.rule, l.orgId, l.buyer, l.yearFrom, l.yearTo, l.cents, l.strength, JSON.stringify(l.facts), JSON.stringify(l.contracts));

  const quality = {
    builtOn: today,
    rows: { grants: grantRows, soleSource: contracts.length, federal: federal.length, duplicates, unreadable },
    names: { distinct: names.size, organisations: ranked.length, spellings: spellings.length, withheld: withheldNames },
    grantCents: sums,
    kind: kindQuality,
    match: matchQuality,
    chance: byChance(contracts, { publicBodies }),
    leads: Object.fromEntries([...new Set(leads.map((l) => l.rule))].map((rule) => [rule, leads.filter((l) => l.rule === rule).length])),
  };
  db.prepare("INSERT INTO meta VALUES ('quality', ?)").run(JSON.stringify(quality));
  const manifestFile = path.join(raw, "..", "manifest.json");
  if (existsSync(manifestFile)) db.prepare("INSERT INTO meta VALUES ('manifest', ?)").run(readFileSync(manifestFile, "utf8"));
  db.exec("COMMIT");
  db.exec("ANALYZE; VACUUM;");
  db.close();
  renameSync(partial, out);
  return quality;
}

function isShouting(name: string): boolean {
  return name === name.toUpperCase();
}

/**
 * One line per federal contract. The government reports a contract again each time it is amended,
 * with the new running total, so adding the lines up would count the same money several times.
 */
export function latestFederal(rows: Row[]): { row: Row; cents: number; amendments: number }[] {
  const contracts = new Map<string, { row: Row; cents: number; amendments: number }>();
  rows.forEach((row, i) => {
    if (row.instrument_type === "SOSA") return; // a standing offer is a price list, not money spent
    const value = cents(row.contract_value ?? "");
    if (value === null) return;
    const key = row.procurement_id ? `${row.owner_org}|${row.procurement_id}|${nameKey(row.vendor_name)}` : `row${i}`;
    const amendment = row.instrument_type === "A" ? 1 : 0;
    const before = contracts.get(key);
    if (!before) contracts.set(key, { row, cents: value, amendments: amendment });
    else {
      const later = (row.reporting_period ?? "") >= (before.row.reporting_period ?? "");
      contracts.set(key, { row: later ? row : before.row, cents: later ? value : before.cents, amendments: before.amendments + amendment });
    }
  });
  return [...contracts.values()];
}

/** Trains the person-or-organisation model and measures it on names it never saw. */
function learnKinds(names: Map<string, NameInfo>) {
  const people: string[] = [];
  const organisations: string[] = [];
  for (const info of names.values()) {
    if (hasLegalForm(info.raw)) organisations.push(info.raw);
    else if (info.peoplePayments > 0 && info.otherPayments === 0 && info.contracts === 0 && !saysOrganisation(info.raw)) people.push(info.raw);
  }
  if (people.length < ENOUGH_TO_LEARN || organisations.length < ENOUGH_TO_LEARN) return { model: null, quality: { trained: false as const } };
  const random = seeded(7);
  shuffle(people, random);
  shuffle(organisations, random);
  const [peopleCut, orgCut] = [Math.floor(people.length * 0.7), Math.floor(organisations.length * 0.7)];
  const label = (name: string, organisation: boolean): Labelled => ({ name, organisation });
  const model = KindModel.train(shuffle([...people.slice(0, peopleCut).map((n) => label(n, false)), ...organisations.slice(0, orgCut).map((n) => label(n, true))], random));
  const heldPeople = people.slice(peopleCut);
  const heldOrgs = organisations.slice(orgCut);
  const leak = heldPeople.filter((n) => model.probability(n) >= KEEP_AT).length / heldPeople.length;
  const found = heldOrgs.filter((n) => model.probability(n) >= KEEP_AT).length / heldOrgs.length;
  if (leak > WORST_LEAK) throw new Error(`The filter would name ${(leak * 100).toFixed(2)}% of held-out private people (limit ${WORST_LEAK * 100}%). Nothing was built.`);
  return { model, quality: { trained: true as const, heldOutPeople: heldPeople.length, peopleNamed: leak, heldOutOrganisations: heldOrgs.length, organisationsFound: found } };
}

/** Trains the spelling matcher on contracts whose amendments spell the vendor differently. */
function learnMatches(spellings: Named[], keys: string[], sharedNumber: Map<string, Set<string>>, weights: WordWeights) {
  const at = new Map(keys.map((key, i) => [key, i]));
  const together = new Set<string>();
  const pairs: { x: number[]; same: boolean; apart: boolean }[] = [];
  const id = (a: number, b: number) => `${Math.min(a, b)}|${Math.max(a, b)}`;
  for (const vendors of sharedNumber.values()) {
    const members = [...vendors].map((v) => at.get(v)).filter((i): i is number => i !== undefined);
    // More than four names on one number means the "number" is a label, not a contract.
    if (members.length < 2 || members.length > 4) continue;
    for (const a of members) {
      for (const b of members) {
        if (a >= b || together.has(id(a, b))) continue;
        together.add(id(a, b));
        if (spellings[a].parts.key !== spellings[b].parts.key) pairs.push({ x: compare(spellings[a], spellings[b], weights), same: true, apart: separateBodies(spellings[a], spellings[b]) });
      }
    }
  }
  const random = seeded(5);
  const others: { x: number[]; same: boolean; apart: boolean }[] = [];
  for (const [a, b] of shuffle([...candidatePairs(spellings, weights)], random)) {
    if (others.length >= 6000) break;
    // Nearly identical names are left out of the "different" examples: many of them are the same body.
    if (together.has(id(a, b)) || jaroWinkler(spellings[a].parts.key, spellings[b].parts.key) > 0.93) continue;
    others.push({ x: compare(spellings[a], spellings[b], weights), same: false, apart: separateBodies(spellings[a], spellings[b]) });
  }
  if (pairs.length < 50 || others.length < 50) {
    // Too little to learn from: weights set by hand from the full build of 2026-12-23.
    const width = 9;
    return { model: new MatchModel([0.01, 1.77, -0.83, 0.27, 0.21, 0.55, 1.4, 0.08, -0.43], -5.18, [0.62, 0.19, 0.33, 0.13, 0.12, -0.02, -0.02, 0.05, 0.7], [0.15, 0.24, 0.3, 0.33, 0.28, 0.35, 0.4, 0.2, 0.19].slice(0, width)), quality: { trained: false as const } };
  }
  shuffle(pairs, random);
  const joins = (p: (typeof pairs)[number]) => !p.apart && model.probability(p.x) >= JOIN_AT;
  const cut = (list: typeof pairs) => Math.floor(list.length * 0.7);
  const model = MatchModel.train([...pairs.slice(0, cut(pairs)), ...others.slice(0, cut(others))]);
  const heldSame = pairs.slice(cut(pairs));
  const heldOther = others.slice(cut(others));
  return {
    model,
    quality: {
      trained: true as const,
      joinAt: JOIN_AT,
      askAt: ASK_AT,
      heldOutSame: heldSame.length,
      joined: heldSame.filter(joins).length / heldSame.length,
      heldOutDifferent: heldOther.length,
      wronglyJoined: heldOther.filter(joins).length,
    },
  };
}

// Run directly (`npm run data:build`), not when a test imports build().
if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const raw = path.join(import.meta.dirname, "..", "data", "raw");
  if (!existsSync(path.join(raw, "ab-sole-source.csv"))) {
    console.error("The public files aren't here yet. Run: npm run data:fetch");
    process.exit(1);
  }
  const quality = await build({ raw, out: DB_FILE });
  writeFileSync(path.join(raw, "..", "quality.json"), `${JSON.stringify(quality, null, 2)}\n`);
  console.log(JSON.stringify(quality, null, 2));
}
