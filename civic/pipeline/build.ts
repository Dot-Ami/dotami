import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { CsvParser, cents, isoDate, readCsv } from "../lib/money/csv.ts";
import { DB_FILE, INDEXES, SCHEMA } from "../lib/money/db.ts";
import { ASK_AT, JOIN_AT, MatchModel, WordWeights, candidatePairs, compare, jaroWinkler, join, named, separateBodies, type Named } from "../lib/money/match.ts";
import { FUNDING_TYPES, SOUND_GRANTS } from "../lib/money/known-issues.ts";
import { displayName, nameParts, postalCode } from "../lib/money/names.ts";
import { PersonWords, carriesPersonsName, giftName, isInstitution, isPersonsName, mayListUnpaid, mayName, oneProfessional, storedDescription, storedName, storedNumber, type Judge } from "../lib/money/private.ts";
import { KindModel, PEOPLE_PROGRAM, hasLegalForm, saysOrganisation, seeded, shuffle, sidesOf, type Labelled } from "../lib/money/recipient-kind.ts";
import { byChance, findLeads, type Contract } from "../lib/money/leads.ts";
import { LIST_SOURCES, listKey, mayShowOther, readListed } from "../lib/further/lists.ts";
import { readNonprofits, sameBody } from "../lib/money/registers.ts";
import { ROLE_SOURCES, SOURCES } from "../lib/money/sources.ts";
import { readXlsx } from "../lib/money/xlsx.ts";
import { loadCharities } from "./charities.ts";
import { loadCorporations } from "./corporations.ts";
import { hiddenPeople, nameChecks, sameMember } from "../lib/roles/hidden.ts";
import { albertaDay } from "../lib/today.ts";
import { mayShow, type Role } from "../lib/roles/rules.ts";

/**
 * Builds data/alberta.db from the files in data/raw/. Reads every file twice: once to learn which
 * names are organisations and which spellings belong together, once to store the money.
 *
 * Private people never reach the database. A name is dropped the moment it is judged not to be an
 * organisation's, or when an organisation received less than NAME_FLOOR in all; the payment still
 * counts, by program and year. data/quality.json records how well both models did on names held
 * back from training, and the build stops if the first one lets too many people through.
 */

/** One payment this large to a name we can't place is more likely an organisation's than a person's. */
const LARGE_PAYMENT = 100_000_00;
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

/**
 * Alberta's own departments and funds. Money "granted" to them has moved inside government, and can
 * be counted again when they pay it out. Checked by hand against the largest recipients of each
 * year, 2026-12-23: these are paying units in the same files.
 */
const GOVERNMENT =
  /\b(?:ALBERTA SCHOOL FOUNDATION FUND|ALBERTA SOCIAL HOUSING CORP(?:ORATION)?|^ ?ENVIRONMENT AND (?:PARKS|PROTECTED AREAS)|EP AND ENHANCEMENT FUND|ENVIRONMENTAL PROTECTION AND ENHANCEMENT FUND|TECHNOLOGY ?,? ?INNOVATION ?(?:&|AND)? ?EMISSIONS ?RED\w*|ALBERTA FOUNDATION FOR THE ARTS|ALBERTA SPORT CONNECTION|ENERGY EFFICIENCY ALBERTA|ALBERTA RISK MANAGEMENT FUND)/;
const PUBLIC_BODY =
  /\b(?:WORKERS COMPENSATION BOARD|ALBERTA ENERGY REGULATOR|TEACHERS RETIREMENT FUND|CLIMATE CHANGE AND EMISSIONS MANAGEMENT|EMISSIONS REDUCTION ALBERTA|ALBERTA CAPITAL FINANCE|INVEST ALBERTA CORPORATION|CANADIAN ENERGY CENTRE|LIVESTOCK (?:& |AND )?MEAT AGENCY|CANADA MORTGAGE (?:& |AND )?HOUSING|HEALTH SHARED SERVICES|METIS SETTLEMENTS GENERAL COUNCIL|BANFF CENTRE|CAPITAL REGION HOUSING|AEMERA|CHARTER SCHOOL|(?:WASTEWATER|WATER) (?:SERVICES )?COMMISSION|STATISTICS CANADA|BROADCASTING CORPORATION|CONVENTION CENTRE AUTHORITY|FINANCE CANADA|BOARD OF EDUCATION|PUBLIC SCHOOLS|PUBLIC SD|ALBERTA PETROLEUM MARKETING|ALBERTA ELECTRIC SYSTEM OPERATOR|ALBERTA GAMING|SCHOOL (?:DIVISION|DISTRICT|AUTHORITY)|SCHOOL JURISDICTION|REGIONAL DIVISION|UNIVERSITY|COLLEGE|POLYTECHNIC|TOWN OF|CITY OF|VILLAGE OF|COUNTY|MUNICIPAL DISTRICT|M D OF|MD OF|REGIONAL MUNICIPALITY|SPECIAL AREAS|HEALTH SERVICES|HEALTH AUTHORITY|RECEIVER GENERAL|R C M P|RCMP|GOVERNMENT OF|MINISTER OF|FIRST NATION|CREE NATION|METIS SETTLEMENT|TRIBE|INSTITUTE OF TECHNOLOGY|CATHOLIC SEPARATE|CATHOLIC SCHOOLS|FRANCOPHONE EDUCATION|CONSEIL SCOLAIRE|AGRICULTURE FINANCIAL SERVICES|CALGARY HOUSING COMPANY|CIVIDA|HORSE RACING ALBERTA|FNDF|FIRST NATIONS DEVELOPMENT|METIS NATION|(?:TSUU T ?INA|STONEY NAKODA|SIKSIKA|PIIKANI|ENOCH|ERMINESKIN|SAMSON|MONTANA) NATION|CHARTER ACADEMY|HOUSING AUTHORITY|FOUNDATION FOR THE ARTS|LAW ENFORCEMENT RESPONSE|SOCIAL HOUSING CORPORATION|RECOVERY ALBERTA|ACUTE CARE ALBERTA|PRIMARY CARE ALBERTA|ASSISTED LIVING ALBERTA|ALBERTA INNOVATES|TRAVEL ALBERTA|ALBERTA BLUE CROSS)\b/;

/** Two funds the grant files shorten past recognising. */
const WRITTEN_OUT = new Map([
  ["TECHNOLOGYINNOVATION&EMISSIONSREDTNFUND", "Technology Innovation and Emissions Reduction Fund"],
  ["EP AND ENHANCEMENT FUND", "Environmental Protection and Enhancement Fund"],
]);

/**
 * A public body, as far as its name shows it. A company called "…Health Services Inc." or "…College
 * Ltd." isn't one on the strength of those words, unless it is Alberta Health Services' own.
 */
export function isPublicBody(raw: string): boolean {
  const { words, board } = nameParts(raw);
  const text = ` ${words.join(" ")} ${raw.toUpperCase().replace(/'/g, "")} `;
  const company = sidesOf(raw).some((side) => nameParts(side).legal.some((form) => form !== "CO"));
  return Boolean(board) || PUBLIC_BODY.test(company ? text.replace(/(?<!ALBERTA )\bHEALTH SERVICES\b|\b(?:COLLEGE|COUNTY|UNIVERSITY)\b/g, " ") : text);
}

type Row = Record<string, string>;
interface NameInfo {
  raw: string;
  peoplePayments: number;
  otherPayments: number;
  cents: number;
  /** Money that moved either way. A payment and its reversal net to nothing but are still worth naming. */
  moved: number;
  /** What departments paid it as a supplier. Kept apart: the same work may already be counted as a contract. */
  paid: number;
  contracts: number;
  postal: Set<string>;
  city: Set<string>;
  records: number;
}

const clean = (raw: string | undefined) => (raw ?? "").replace(/\s+/g, " ").trim();
const nameKey = (raw: string) => clean(raw).toUpperCase();
/** Who a grant row pays, or "" when it names nobody: left blank, or a kind of funding where the name goes. */
const recipientKey = (raw: string) => (FUNDING_TYPES.has(nameKey(raw)) ? "" : nameKey(raw));

/** "2026 - 2027", "2015" → the year the fiscal year starts (April 1). */
export function fiscalYear(value: string): number | null {
  const match = /(\d{4})/.exec(value);
  return match ? Number(match[1]) : null;
}

const SMALL = new Set(["AND", "OF", "THE", "FOR", "IN", "TO"]);
/** "ADVANCED EDUCATION" → "Advanced Education", so one ministry isn't listed twice for its capitals. */
export function ministryName(raw: string): string {
  return clean(raw.replace(/^["'\s]+|["'\s]+$/g, ""))
    .replace(/,(?=\S)/g, ", ")
    .replace(/&/g, "and")
    .toLowerCase()
    .replace(/[a-z][a-z'’]*/g, (word, at) => (at > 0 && SMALL.has(word.toUpperCase()) ? word : word[0].toUpperCase() + word.slice(1)));
}

/** Two names the files misspell. */
const MISSPELT: Record<string, string> = { "Public Service Commision": "Public Service Commission", "Mental Health and Addictions": "Mental Health and Addiction" };

/**
 * One name for each ministry. Two years print one of them without spaces
 * ("CULTURE,MULTICULTURALISMANDSTATUSOFWOMEN"), so names are compared without spaces or marks and the
 * best-spaced spelling is the one shown.
 */
export class Ministries {
  private readonly best = new Map<string, string>();
  private readonly key = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
  learn(raw: string | undefined): void {
    const name = ministryName(raw ?? "");
    const before = this.best.get(this.key(name));
    if (!before || name.split(" ").length > before.split(" ").length) this.best.set(this.key(name), name);
  }
  name(raw: string | undefined): string {
    const name = ministryName(raw ?? "");
    const best = this.best.get(this.key(name)) ?? name;
    return MISSPELT[best] ?? best;
  }
}

/**
 * "ACS238035(a)", "CV2016-012 (A)", "ACS264533(a) CW2251440", "037488a", "C11151/Amend 1" → the
 * contract being amended, and that this row is an amendment. The province's page describes only
 * "(a)", but Health, Service Alberta and Technology write a bare "a" after the number.
 */
export function contractNumber(raw: string): { base: string | null; amendment: boolean } {
  const mark = /\(\s*[a-z](?:-?\d+)?\s*\)|(?<=\d)\s?a$|(?<=\d)[-_ ]?A0?\d$|\/?\s*amend(?:ment)?\.?\s*\d*\s*$/i;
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

export async function build({ raw, out, today = albertaDay(new Date()), log = console.log as (line: string) => void }: { raw: string; out: string; today?: string; log?: (line: string) => void }) {
  const file = (id: string) => path.join(raw, SOURCES.find((s) => s.id === id)!.file);
  const grantFiles = SOURCES.filter((s) => s.id.startsWith("ab-grants")).map((s) => ({ id: s.id, path: path.join(raw, s.file) })).filter((f) => existsSync(f.path));
  const soleFile = file("ab-sole-source");
  const federalFile = file("ca-contracts");

  // --- first reading: every name, and what it was paid for ---------------------------------------
  const names = new Map<string, NameInfo>();
  const ministries = new Ministries();
  const see = (rawName: string, amount: number): NameInfo | null => {
    const key = nameKey(rawName);
    if (!key) return null;
    let info = names.get(key);
    if (!info) names.set(key, (info = { raw: clean(rawName), peoplePayments: 0, otherPayments: 0, cents: 0, moved: 0, paid: 0, contracts: 0, postal: new Set(), city: new Set(), records: 0 }));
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
      const info = see(recipientKey(row.Recipient) && row.Recipient, cents(row.Amount ?? "") ?? 0);
      grantRows += 1;
      ministries.learn(row.Ministry);
      if (!info) continue;
      if (PEOPLE_PROGRAM.test((row.Program ?? "").toUpperCase())) info.peoplePayments += 1;
      else info.otherPayments += 1;
    }
  }
  const sole: Row[] = [];
  const sharedNumber = new Map<string, Set<string>>();
  for await (const row of readCsv(soleFile)) {
    sole.push(row);
    ministries.learn(row.department);
    const info = see(row.vendor, cents(row.contractAmount) ?? 0);
    if (!info) continue;
    info.contracts += 1;
    const postal = postalCode(row.vendorPostalCode);
    if (postal) info.postal.add(postal);
    if (row.vendorCity && !/^\W*(?:n\W?a|none|nil|null|unknown)?\W*$/i.test(row.vendorCity)) info.city.add(row.vendorCity.trim().toUpperCase());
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
  const paidFiles = SOURCES.filter((s) => s.id.startsWith("ab-paid")).map((s) => path.join(raw, s.file)).filter((p) => existsSync(p));
  const paid = paidFiles.flatMap(paymentsIn);
  for (const p of paid) {
    ministries.learn(p.buyer);
    if (p.pooled) continue;
    const info = see(p.payee, 0)!;
    info.paid += Math.abs(p.cents);
    info.otherPayments += 1;
  }
  log(`${grantRows.toLocaleString("en-CA")} grant payments, ${sole.length.toLocaleString("en-CA")} sole-source contracts, ${names.size.toLocaleString("en-CA")} distinct names`);

  // --- who is an organisation ----------------------------------------------------------------------
  const { model, quality: kindQuality } = learnKinds(names);
  const judge: Judge = {
    model,
    words: new PersonWords(
      [...names.values()].filter(onlyPaidAsPerson).map((info) => info.raw),
      [...names.values()].filter((info) => hasLegalForm(info.raw)).map((info) => info.raw),
    ),
  };
  /** What each kept name is stored as. Every name written below comes from here, never from the file. */
  const stored = new Map<string, string>();
  let withheldNames = 0;
  for (const [key, info] of names) {
    const text = storedName(info.raw, judge);
    const byWords = saysOrganisation(text);
    // Where every payment came from a program for private people, only the words can vouch for a name.
    const byModel = !byWords && model !== null && !(info.peoplePayments > 0 && info.otherPayments === 0) && model.probability(text) >= KEEP_AT;
    if (mayName(info.raw, text, byWords || byModel, Math.max(info.moved, info.paid) >= SMALL_BUSINESS, judge)) stored.set(key, text);
    else withheldNames += 1;
  }

  // --- which spellings are one organisation -------------------------------------------------------
  const spellings: Named[] = [];
  const spellingKeys: string[] = [];
  for (const [key, text] of stored) {
    const info = names.get(key)!;
    // A spelling below the floor may still belong to an organisation above it, so all are compared.
    spellings.push(named(text, info.postal, info.city, info.records));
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
  // The larger of the two, not their sum: a contract and the payment for it are the same money.
  const size = (members: number[]) => Math.max(moved(members), members.reduce((sum, i) => sum + names.get(spellingKeys[i])!.paid, 0));
  const isNamed = (members: number[]) => size(members) >= NAME_FLOOR || members.some((i) => names.get(spellingKeys[i])!.contracts > 0);
  const ranked = [...groups.entries()].filter(([, members]) => isNamed(members)).sort((a, b) => total(b[1]) - total(a[1]) || a[0] - b[0]);
  const orgOf = new Map<string, number>();
  /** Small firms that carry a person's name. */
  const hiddenOrgs = new Set<number>();
  /** Small firms judged not to carry one, for a person to read through once questions name them. */
  const smallAndNamed = new Map<number, string>();
  const idOfSpelling = new Map<number, number>();

  const partial = `${out}.partial`;
  rmSync(partial, { force: true });
  const db = new DatabaseSync(partial);
  db.exec("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;");
  db.exec(SCHEMA);
  db.exec("BEGIN");
  const insertOrg = db.prepare("INSERT INTO org (id, name, slug, city, public_body, person_named, maybe_person) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const insertAlias = db.prepare("INSERT INTO alias (org_id, name, score, records) VALUES (?, ?, ?, ?)");
  const slugs = new Set<string>();
  ranked.forEach(([leader, members], position) => {
    const id = position + 1;
    // Shown under its best-written spelling: mixed case reads better than capitals and is more often complete.
    const shown = [...members].sort((a, b) => Number(isShouting(spellings[a].raw)) - Number(isShouting(spellings[b].raw)) || spellings[b].records - spellings[a].records)[0];
    // Some files cut long names off mid-word ("…Catholic Separate Scho"). Prefer a spelling that finishes the word.
    const cut = spellings[shown].raw.toUpperCase();
    const whole = cut.length < 30 ? undefined : members.find((i) => spellings[i].raw.length > cut.length && spellings[i].raw.toUpperCase().startsWith(cut) && /[A-Z]/i.test(spellings[i].raw[cut.length]));
    // A board goes by its newest full name: "Calgary School Division", not "Calgary School District 19".
    const board = members.filter((i) => spellings[i].parts.board && /\b(?:DIVISION|REGION)$/i.test(spellings[i].raw)).sort((a, b) => spellings[b].records - spellings[a].records)[0];
    const name = WRITTEN_OUT.get(cut) ?? displayName(board === undefined ? spellings[whole ?? shown].raw : spellings[board].raw.replace(/^the (?:board of trustees of (?:the )?)?/i, "").replace(/separtate/i, "SEPARATE"));
    const cities = new Map<string, number>();
    for (const i of members) for (const city of spellings[i].city) cities.set(city, (cities.get(city) ?? 0) + spellings[i].records);
    const city = [...cities.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    let slug = nameParts(name).key.toLowerCase().replace(/ /g, "-").slice(0, 70) || "organisation";
    if (slugs.has(slug)) slug = `${slug}-${id}`;
    slugs.add(slug);
    const publicBody = members.some((i) => GOVERNMENT.test(spellings[i].raw.toUpperCase())) ? 2 : Number(members.some((i) => isPublicBody(spellings[i].raw)));
    const carriesName = members.some((i) => carriesPersonsName(spellings[i].raw, judge));
    const personNamed = members.some((i) => oneProfessional(spellings[i].raw)) || (size(members) < SMALL_BUSINESS && carriesName && !members.some((i) => isInstitution(spellings[i].raw)));
    if (!personNamed && size(members) < SMALL_BUSINESS) smallAndNamed.set(id, name);
    insertOrg.run(id, name, slug, city ? ministryName(city) : null, publicBody, Number(personNamed), Number(personNamed || (carriesName && !publicBody)));
    const written = new Map<string, { score: number; records: number }>();
    for (const i of members) {
      orgOf.set(spellingKeys[i], id);
      idOfSpelling.set(i, id);
      const before = written.get(spellings[i].raw);
      written.set(spellings[i].raw, { score: Math.max(before?.score ?? 0, i === leader ? 1 : joined.score[i]), records: (before?.records ?? 0) + spellings[i].records });
    }
    for (const [text, { score, records }] of written) insertAlias.run(id, text, score, records);
    if (personNamed) hiddenOrgs.add(id);
  });
  const insertMaybe = db.prepare("INSERT INTO maybe_same (a, b, score) VALUES (?, ?, ?)");
  const maybeSeen = new Set<string>();
  for (const { a, b, score } of joined.maybe) {
    const [x, y] = [idOfSpelling.get(a), idOfSpelling.get(b)];
    if (!x || !y || x === y || maybeSeen.has(`${Math.min(x, y)}-${Math.max(x, y)}`)) continue;
    maybeSeen.add(`${Math.min(x, y)}-${Math.max(x, y)}`);
    insertMaybe.run(Math.min(x, y), Math.max(x, y), score);
  }

  // --- registers: who else says these organisations exist -------------------------------------------
  const spellingsByKey = new Map<string, number[]>();
  spellings.forEach((s, i) => idOfSpelling.has(i) && (spellingsByKey.get(s.parts.key) ?? spellingsByKey.set(s.parts.key, []).get(s.parts.key)!).push(i));
  /** The organisations in our records that go by exactly this name. */
  const goingBy = (name: string) => [...new Set((spellingsByKey.get(nameParts(name).key) ?? []).filter((i) => sameBody(spellings[i].raw, name)).map((i) => idOfSpelling.get(i)!))];
  const registers = { nonprofits: 0, nonprofitsMatched: 0, nonprofitsWithheld: 0 };
  if (existsSync(file("ab-nonprofits"))) {
    const insert = db.prepare("INSERT INTO nonprofit VALUES (NULL, ?, ?, ?, ?, ?, ?)");
    for (const line of readNonprofits(readXlsx(file("ab-nonprofits")))) {
      registers.nonprofits += 1;
      const ids = goingBy(line.name);
      if (ids.length) registers.nonprofitsMatched += 1;
      else if (!mayListUnpaid(line.name, judge)) registers.nonprofitsWithheld += 1;
      else ids.push(0);
      for (const id of ids) insert.run(id || null, displayName(storedName(line.name, judge)), line.kind, line.status, line.registered, line.city ? ministryName(line.city) : null);
    }
  }

  const townOf = db.prepare("SELECT city FROM org WHERE id = ?");
  const charities = loadCharities({ db, file, goingBy, cityOf: (id) => (townOf.get(id) as { city: string | null }).city, isPublicBody, typedName: (name) => giftName(name, judge, isPublicBody), isPerson: (name) => isPersonsName(name, judge) });
  log(`${charities.alberta.toLocaleString("en-CA")} Alberta charities, ${charities.returns.toLocaleString("en-CA")} yearly returns, ${charities.gifts.toLocaleString("en-CA")} gifts`);
  const mayLookUp = spellings.flatMap((s, i) => (idOfSpelling.has(i) && !hiddenOrgs.has(idOfSpelling.get(i)!) ? [{ id: idOfSpelling.get(i)!, name: s.raw }] : []));
  const corporations = await loadCorporations({ db, file, spellings: mayLookUp });
  log(`${corporations.read.toLocaleString("en-CA")} federal companies read, ${corporations.kept.toLocaleString("en-CA")} kept`);

  // --- Canada's own lists of sanctioned and terrorist organisations. Kept apart: nothing here is joined to an organisation by name.
  const insertListed = db.prepare("INSERT INTO listed VALUES (?, ?, ?, ?, ?, ?)");
  let listed = 0;
  for (const source of LIST_SOURCES.filter((s) => existsSync(file(s.id)))) {
    readListed(source.id.replace("ca-listed-", ""), readFileSync(file(source.id), "utf8")).forEach((entry, i) => {
      listed += 1;
      insertListed.run(source.id, i, listKey(entry.name), entry.name, entry.name, entry.name);
      // Some of the other names are people's. Those are counted, and not kept.
      for (const { name, printed, own } of entry.others) {
        if (own || [name, printed].every((text) => mayShowOther(text, (n) => judge.words.names(n) !== null || judge.words.isGiven(n)))) insertListed.run(source.id, i, listKey(name), name, entry.name, printed);
        else insertListed.run(source.id, i, "", "", entry.name, "");
      }
    });
  }

  // --- second reading: the money --------------------------------------------------------------------
  const contracts: Contract[] = [];
  const insertContract = db.prepare("INSERT INTO contract VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  let duplicates = 0;
  let unreadable = 0;
  let mayRepeat = 0;
  const contractSeen = new Map<string, string[]>();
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
    // One contract printed twice. Most are alike in every column; a few differ in an address or in the reason given.
    const listing = JSON.stringify([row.contractNumber, row.vendor, row.contractAmount, row.startDate, row.endDate, row.contractServices, row.department, row.fiscalYear]);
    if (contractSeen.has(listing)) {
      duplicates += 1;
      return;
    }
    contractSeen.set(listing, []);
    // The same number, supplier, amount and dates again, with the work described in nearly the same
    // words, is probably one contract entered twice. It stays in the list, marked, and out of totals.
    const twin = JSON.stringify([clean(row.contractNumber).replace(/\W/g, "").toUpperCase(), orgOf.get(nameKey(row.vendor)) ?? nameKey(row.vendor), amount, start, end, ministryName(row.department)]);
    const work = nameKey(row.contractServices);
    const repeat = (contractSeen.get(twin) ?? []).some((other) => nearlySame(other, work));
    if (repeat) mayRepeat += 1;
    contractSeen.set(twin, [...(contractSeen.get(twin) ?? []), work]);
    const numbered = contractNumber(row.contractNumber);
    // Some rows say it in words only: "Amendment for electricity retail services…", $40 million.
    const amendment = numbered.amendment || /^(?:contract )?amend(?:ment|ing)\b/i.test(clean(row.contractServices));
    const orgId = orgOf.get(nameKey(row.vendor)) ?? null;
    const hidden = orgId === null || hiddenOrgs.has(orgId);
    const reason = clean(row.permittedSituations).toLowerCase();
    const contract: Contract = {
      id: contracts.length + 1,
      row: i + 2, // the row in the government's file, counting its heading as row 1
      number: storedNumber(clean(row.contractNumber), row.vendor, hidden ? null : stored.get(nameKey(row.vendor))!),
      base: numbered.base,
      amendment,
      repeat,
      followOn: !amendment && followsOn(row.contractNumber, numbersOf.get(`${ministryName(row.department)}|${nameKey(row.vendor)}`)!),
      buyer: ministries.name(row.department),
      orgId,
      vendor: orgId ? stored.get(nameKey(row.vendor))! : null,
      start,
      end,
      cents: amount,
      // What the work was can name the person who did it, so it goes with the name.
      services: orgId ? storedDescription(clean(row.contractServices), reason, judge) : null,
      reason,
      year,
      humanServices: row.special === "True",
    };
    contracts.push(contract);
    insertContract.run(contract.id, contract.row, contract.number, amendment ? 1 : contract.followOn ? 2 : 0, contract.buyer, orgId, contract.vendor, start, end, amount, contract.services, contract.reason, year, Number(contract.humanServices), Number(repeat));
  });

  const grants = new Map<string, { orgId: number; ministry: string; program: string; year: number; payments: number; cents: number; reversed: number; first: string | null; last: string | null }>();
  const rest = new Map<string, { kind: string; ministry: string; program: string; year: number; payments: number; cents: number }>();
  const sums = { organisations: 0, unnamed: 0, people: 0, unsure: 0, small: 0 };
  for (const { path: p } of grantFiles) {
    for await (const row of readCsv(p)) {
      const amount = cents(row.Amount ?? "");
      const year = fiscalYear(row.DisplayFiscalYear ?? "");
      if (amount === null || year === null) {
        unreadable += 1;
        continue;
      }
      const ministry = ministries.name(row.Ministry);
      const program = clean(row.Program) || "Not stated";
      const key = recipientKey(row.Recipient);
      const orgId = orgOf.get(key);
      if (!orgId) {
        // Some rows name nobody: pooled sums such as all doctors' billings. The government's doing, not our filter's.
        const kind = !key ? "unnamed" : stored.has(key) ? "small" : Math.abs(amount) >= LARGE_PAYMENT ? "unsure" : "people";
        const id = `${kind}|${ministry}|${program}|${year}`;
        const entry = rest.get(id) ?? { kind, ministry, program, year, payments: 0, cents: 0 };
        entry.payments += 1;
        entry.cents += amount;
        rest.set(id, entry);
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
  const insertRest = db.prepare("INSERT INTO rest VALUES (?, ?, ?, ?, ?, ?)");
  for (const e of rest.values()) insertRest.run(e.kind, e.ministry, e.program, e.year, e.payments, e.cents);

  const paidSums = { organisations: 0, pooled: 0, people: 0, unsure: 0, small: 0 };
  const paidTo = new Map<string, number>();
  for (const p of paid) {
    const key = nameKey(p.payee);
    const orgId = p.pooled ? undefined : orgOf.get(key);
    const kind = orgId ? "organisations" : p.pooled ? "pooled" : stored.has(key) ? "small" : Math.abs(p.cents) >= LARGE_PAYMENT ? "unsure" : "people";
    paidSums[kind] += p.cents;
    const id = `${orgId ?? kind}|${ministries.name(p.buyer)}|${p.year}`;
    paidTo.set(id, (paidTo.get(id) ?? 0) + p.cents);
  }
  const insertPaid = db.prepare("INSERT INTO paid VALUES (?, ?, ?, ?)");
  const insertPaidOther = db.prepare("INSERT INTO paid_other VALUES (?, ?, ?, ?)");
  for (const [id, value] of paidTo) {
    const [who, buyer, year] = id.split("|");
    if (/^\d+$/.test(who)) insertPaid.run(Number(who), buyer, Number(year), value);
    else insertPaidOther.run(buyer, Number(year), who, value);
  }

  const insertFederal = db.prepare("INSERT INTO federal VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  // Now that spellings are joined, one contract reported under two of them is still one contract.
  const federalOnce = new Map<string, ReturnType<typeof latestFederal>[number]>();
  latestFederal(federal).forEach((contract, i) => {
    const id = federalId(contract.row, String(orgOf.get(nameKey(contract.row.vendor_name)) ?? nameKey(contract.row.vendor_name))) ?? `row${i}`;
    const before = federalOnce.get(id);
    if (!before || replaces(contract.row, before.row)) federalOnce.set(id, { ...contract, amendments: Math.max(contract.amendments, before?.amendments ?? 0) });
  });
  [...federalOnce.values()].forEach(({ row, cents: value, amendments }, i) => {
    const orgId = orgOf.get(nameKey(row.vendor_name)) ?? null;
    insertFederal.run(i + 1, orgId, clean(row.procurement_id) || null, clean(row.owner_org_title).split("|")[0].trim(), isoDate(row.contract_date), value, cents(row.original_value ?? ""), amendments, orgId ? storedDescription(clean(row.description_en), "", judge) : null, clean(row.solicitation_procedure) || null, /^\d+$/.test(row.number_of_bids ?? "") ? Number(row.number_of_bids) : null);
  });

  // Someone hidden keeps their posts here without their name, so "who was the minister?" can say that
  // a post existed without offering the next closest person. Their place in the MLA list is blank too.
  const hiddenCodes = hiddenPeople();
  const officeFiles = ROLE_SOURCES.map((source) => ({ source, from: path.join(raw, source.file) })).filter(({ from }) => existsSync(from)).map(({ source, from }) => ({ source, roles: JSON.parse(readFileSync(from, "utf8")) as Role[] }));
  const hiddenRoles = officeFiles.flatMap(({ roles }) => roles.filter((r) => hiddenCodes.has(r.person)));
  const strays = [...hiddenCodes].filter((code) => !hiddenRoles.some((r) => r.person === code));
  if (strays.length) log(`data/hidden-people.txt: these codes match nobody now. A list may have changed how it spells a name, so look the person up again: ${strays.join(", ")}`);

  const mlaFile = file("ab-mlas");
  if (existsSync(mlaFile)) {
    const insert = db.prepare("INSERT OR REPLACE INTO mla VALUES (?, ?, ?, ?, ?, ?)");
    const parser = new CsvParser();
    const records = [...parser.push(readFileSync(mlaFile, "utf8")), ...parser.end()];
    // Two lines about the file come before the heading, and two columns are both called "Phone Number".
    const heading = records.findIndex((r) => r[0] === "Constituency Number");
    const at = (name: string) => records[heading].indexOf(name);
    for (const r of records.slice(heading + 1)) {
      // The first is the Legislature office, blank for nearly everyone; the second is the office in the riding.
      const phone = clean(r[records[heading].lastIndexOf("Phone Number")]) || clean(r[at("Phone Number")]) || null;
      const field = (name: string) => clean(r[at(name)]) || null;
      const [riding, name] = [field("Constituency Name"), `${field("MLA First Name")} ${field("MLA Last Name")}`];
      if (!riding || !field("MLA Last Name")) continue;
      if (hiddenRoles.some((h) => sameMember(h, { name, riding }))) insert.run(riding, "", null, null, null, null);
      else insert.run(riding, name, field("MLA Title"), field("Caucus"), field("Email"), phone);
    }
  }

  // --- who holds or held public office: only what pipeline/fetch.ts already picked out ---------------
  const manifestFile = path.join(raw, "..", "manifest.json");
  const manifest = existsSync(manifestFile) ? (JSON.parse(readFileSync(manifestFile, "utf8")) as Record<string, { fetchedAt: string }>) : {};
  const insertRole = db.prepare("INSERT INTO role VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const hiddenNames = new Set(officeFiles.flatMap(({ roles }) => roles.filter((r) => hiddenCodes.has(r.person)).flatMap(nameChecks)));
  db.prepare("INSERT INTO meta VALUES ('hidden-names', ?)").run(JSON.stringify([...hiddenNames])); // so an address that holds one still isn't sent anywhere
  for (const { source, roles } of officeFiles) {
    const readOn = manifest[source.id] ? albertaDay(new Date(manifest[source.id].fetchedAt)) : today;
    for (const r of roles) {
      if (hiddenCodes.has(r.person)) insertRole.run(r.person, r.source, "", "", r.office, r.body, null, r.kind, r.start, r.startIs, r.end, r.endIs, "", readOn);
      else if (mayShow(r, readOn, today)) insertRole.run(r.person, r.source, r.given, r.surname, r.office, r.body, r.place, r.kind, r.start, r.startIs, r.end, r.endIs, r.url, readOn);
    }
  }

  db.exec(INDEXES); // before the totals: adding up 20,000 organisations without them takes many minutes
  db.exec(`
    UPDATE org SET
      grants_cents = COALESCE((SELECT SUM(cents) FROM grant_total WHERE org_id = org.id AND ${SOUND_GRANTS}), 0),
      sole_cents = COALESCE((SELECT SUM(cents) FROM contract WHERE org_id = org.id AND repeat = 0), 0),
      sole_count = (SELECT COUNT(*) FROM contract WHERE org_id = org.id),
      federal_cents = COALESCE((SELECT SUM(cents) FROM federal WHERE org_id = org.id), 0),
      paid_cents = COALESCE((SELECT SUM(cents) FROM paid WHERE org_id = org.id), 0);
  `);
  db.exec(`UPDATE org SET
      first_year = (SELECT MIN(y) FROM (SELECT MIN(year) y FROM grant_total WHERE org_id = org.id UNION ALL SELECT MIN(year) FROM contract WHERE org_id = org.id UNION ALL SELECT MIN(year) FROM paid WHERE org_id = org.id)),
      last_year = (SELECT MAX(y) FROM (SELECT MAX(year) y FROM grant_total WHERE org_id = org.id UNION ALL SELECT MAX(year) FROM contract WHERE org_id = org.id UNION ALL SELECT MAX(year) FROM paid WHERE org_id = org.id))`);

  // --- patterns worth a question --------------------------------------------------------------------
  const publicBodies = new Set((db.prepare("SELECT id FROM org WHERE public_body > 0").all() as { id: number }[]).map((o) => o.id));
  const leads = findLeads(contracts, { publicBodies });
  const insertLead = db.prepare("INSERT INTO lead VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (const l of leads) insertLead.run(l.id, l.rule, l.orgId, l.buyer, l.yearFrom, l.yearTo, l.cents, l.strength, JSON.stringify(l.facts), JSON.stringify(l.contracts));

  // Every name a question shows for a small supplier, for a person to read: the last check on the filter.
  const shown = [...new Set(leads.flatMap((l) => (l.orgId !== null ? [l.orgId] : l.contracts.map((id) => contracts[id - 1].orgId!))))].flatMap((id) => smallAndNamed.get(id) ?? []);
  log(`Small suppliers that questions name. Read them: none should be a private person.\n  ${shown.sort().join("\n  ")}`);

  const quality = {
    builtOn: today,
    rows: { grants: grantRows, soleSource: contracts.length, federal: federal.length, paid: paid.length, duplicates, mayRepeat, unreadable, offices: (db.prepare("SELECT COUNT(*) n FROM role").get() as { n: number }).n },
    registers: { ...registers, charities, corporations, listed },
    names: { distinct: names.size, organisations: ranked.length, spellings: spellings.length, withheld: withheldNames },
    grantCents: sums,
    paidCents: paidSums,
    kind: kindQuality,
    match: matchQuality,
    chance: byChance(contracts, { publicBodies }),
    leads: Object.fromEntries([...new Set(leads.map((l) => l.rule))].map((rule) => [rule, leads.filter((l) => l.rule === rule).length])),
  };
  db.prepare("INSERT INTO meta VALUES ('quality', ?)").run(JSON.stringify(quality));
  if (model) db.prepare("INSERT INTO meta VALUES ('kind-model', ?)").run(model.toText()); // for names in other registers: mayBeAPerson in lib/money/private.ts
  if (existsSync(manifestFile)) db.prepare("INSERT INTO meta VALUES ('manifest', ?)").run(readFileSync(manifestFile, "utf8"));
  db.exec("COMMIT");
  db.exec("ANALYZE; VACUUM;");
  db.close();
  renameSync(partial, out);
  return quality;
}

/**
 * Payees in the Blue Book that aren't anybody: the province's own lump for small suppliers, and
 * programs it lists in place of the people or firms it paid. Read off the files by hand, down to the
 * smallest, because nothing in them marks which is which.
 */
const POOLED = new RegExp(
  `^(?:20\\d\\d ?)?(?:SUNDRY\\b.*|COMMUNITY ACCESS SUPPORT PROGRAM|CHILD INTERVENTION SERVICES|KINSHIP (?:&|AND) FOSTER CARE SUPPORTS?|SUPPORTS TO PROGRAM DELIVERY SYSTEM|SUPPORTS? FOR PERMANENCY|EMPLOYMENT(?: SUPPORTS?)?|SUPPORTS? TO PERSONS WITH DISABILITIES|SPECIALIZED COMMUNITY SUPPORTS|PROV DISABILITY SUPPORTS INITIATIVE|PDD PROGRAM MANAGEMENT|LOW INCIDENCE SUPPORT SERVICES|CHILD CARE SUBSIDY.*|MOTOR VEHICLE ACCIDENT CLAIMS|ABANDONED SEIZED VEHICLE PROGRAM|COVID-19\\b.*|REGISTRY SERVICE DELIVERY REVIEW|WITNESS (?:EXPENSES|PROGRAM)|SETTLEMENT PROGRAM|(?:SPRING|SOUTHERN ALBERTA|AB|ALBERTA) (?:FLOOD(?:ING)?|WILDFIRES?)\\b.*|REG MUNICIPALITY WOOD BUFFALO RECOVERY)$`,
  "i",
);

/** "IBM CANADA LIMITEDIBM CANADA LIMITEE": the English and French names run together. The first is kept. */
export const oneLanguage = (name: string) => name.replace(/^((\S+?),?\s.*?\b(?:LIMITED|LTD\.?|INC\.?|LLP|CORPORATION|FOUNDATION))\s?(?=\2\b).+$/i, "$1");

/**
 * One Blue Book file. The columns are found by their headings, because one year has a title line
 * above them. An amount that can't be read stops the build: these files have no blank ones.
 */
function paymentsIn(file: string): { payee: string; buyer: string; year: number; cents: number; pooled: boolean }[] {
  const rows = readXlsx(file);
  const heading = rows.findIndex((r) => r.some((cell) => /^payee name$/i.test(cell.trim())));
  const at = (name: RegExp) => rows[heading]?.findIndex((cell) => name.test(cell.trim())) ?? -1;
  const [payee, amount, buyer] = [at(/^payee name$/i), at(/^amount\b/i), at(/^(?:department|ministry)\b/i)];
  if (Math.min(payee, amount, buyer) < 0) throw new Error(`${file}: the columns have changed`);
  const year = fiscalYear(path.basename(file))!;
  return rows
    .slice(heading + 1)
    .filter((r) => r.some((cell) => cell.trim() !== ""))
    .map((r, i) => {
      const value = cents(r[amount] ?? "");
      if (value === null || !clean(r[payee])) throw new Error(`${file}: row ${heading + i + 2} can't be read`);
      const name = oneLanguage(clean(r[payee]));
      return { payee: name, buyer: ministryName(r[buyer] ?? ""), year, cents: value, pooled: POOLED.test(name) };
    });
}

function isShouting(name: string): boolean {
  return name === name.toUpperCase();
}

/**
 * Is this report of a federal contract the newer one? In one quarter the original can be listed after
 * its own amendment, so an amendment beats an original; otherwise the later line in the file wins.
 */
function replaces(next: Row, before: Row): boolean {
  const [a, b] = [next.reporting_period ?? "", before.reporting_period ?? ""];
  return a === b ? !(before.instrument_type === "A" && next.instrument_type === "C") : a > b;
}

/** One contract paid by purchase card is reported each quarter with that quarter's money, and nothing but this note says so. Seen in 19 rows under one number, checked 2026-12-25. */
const BY_CARD = /\bacquisition card transaction/i;
/** What makes two rows reports of one contract: the department, its number for it and the supplier. Null when the file gives no number. */
const federalId = (row: Row, supplier: string): string | null => (row.procurement_id ? [row.owner_org, row.procurement_id, supplier, ...(BY_CARD.test(row.comments_en ?? "") ? [row.contract_date] : [])].join("|") : null);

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
    const key = federalId(row, nameKey(row.vendor_name)) ?? `row${i}`;
    const amendment = row.instrument_type === "A" ? 1 : 0;
    const before = contracts.get(key);
    if (!before) contracts.set(key, { row, cents: value, amendments: amendment });
    else {
      const later = replaces(row, before.row);
      contracts.set(key, { row: later ? row : before.row, cents: later ? value : before.cents, amendments: before.amendments + amendment });
    }
  });
  return [...contracts.values()];
}

/** Paid only by programs for private people, and nothing in the name says otherwise. */
const onlyPaidAsPerson = (info: NameInfo) => info.peoplePayments > 0 && info.otherPayments === 0 && info.contracts === 0 && !hasLegalForm(info.raw) && !saysOrganisation(info.raw);

/** Two descriptions of the same work, give or take a word. */
export function nearlySame(a: string, b: string): boolean {
  const [x, y] = [nameParts(a).words, nameParts(b).words];
  const shared = x.filter((w) => y.includes(w)).length;
  return a === b || shared / Math.max(1, Math.min(x.length, y.length)) >= 0.75 || jaroWinkler(x.join(" "), y.join(" ")) >= 0.95;
}

/** Trains the person-or-organisation model and measures it on names it never saw. */
function learnKinds(names: Map<string, NameInfo>) {
  const people: string[] = [];
  const organisations: string[] = [];
  for (const info of names.values()) {
    if (hasLegalForm(info.raw)) organisations.push(info.raw);
    else if (onlyPaidAsPerson(info)) people.push(info.raw);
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
  const pairs: { x: number[]; same: boolean; apart: boolean; draw: number }[] = [];
  // Which pairs are learned from, and which are held back, is drawn from the names themselves. So a
  // change to a few names changes a few pairs, not the whole draw.
  const lot = spellings.map((s) => [...s.raw].reduce((hash, c) => Math.imul(hash ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5));
  const drawn = (a: number, b: number) => seeded(lot[a] ^ Math.imul(lot[b], 31))();
  const id = (a: number, b: number) => `${Math.min(a, b)}|${Math.max(a, b)}`;
  for (const vendors of sharedNumber.values()) {
    const members = [...vendors].map((v) => at.get(v)).filter((i): i is number => i !== undefined);
    // More than four names on one number means the "number" is a label, not a contract.
    if (members.length < 2 || members.length > 4) continue;
    for (const a of members) {
      for (const b of members) {
        if (a >= b || together.has(id(a, b))) continue;
        together.add(id(a, b));
        if (spellings[a].parts.key !== spellings[b].parts.key) pairs.push({ x: compare(spellings[a], spellings[b], weights), same: true, apart: separateBodies(spellings[a], spellings[b]), draw: drawn(a, b) });
      }
    }
  }
  const others: typeof pairs = [];
  for (const { a, b, draw } of [...candidatePairs(spellings, weights)].map(([a, b]) => ({ a, b, draw: drawn(a, b) })).sort((p, q) => p.draw - q.draw)) {
    if (others.length >= 6000) break;
    // Nearly identical names are left out of the "different" examples: many of them are the same body.
    if (together.has(id(a, b)) || jaroWinkler(spellings[a].parts.key, spellings[b].parts.key) > 0.93) continue;
    others.push({ x: compare(spellings[a], spellings[b], weights), same: false, apart: separateBodies(spellings[a], spellings[b]), draw });
  }
  if (pairs.length < 50 || others.length < 50) {
    // Too little to learn from: weights set by hand from the full build of 2026-12-23.
    const width = 9;
    return { model: new MatchModel([0.01, 1.77, -0.83, 0.27, 0.21, 0.55, 1.4, 0.08, -0.43], -5.18, [0.62, 0.19, 0.33, 0.13, 0.12, -0.02, -0.02, 0.05, 0.7], [0.15, 0.24, 0.3, 0.33, 0.28, 0.35, 0.4, 0.2, 0.19].slice(0, width)), quality: { trained: false as const } };
  }
  pairs.sort((p, q) => p.draw - q.draw);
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
