import { statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * The built data, one SQLite file on this computer (data/alberta.db), made by `npm run data`. The
 * app opens it read-only. Money is in whole cents. Private people are not in it: their payments
 * are only in `rest`, added up by program and year (lib/money/recipient-kind.ts says why). Its kinds:
 * `people`; `unsure`, single payments of $100,000 or more to a name we can't place; `small`,
 * organisations under the naming floor; and `unnamed`, rows where the government's file gives no
 * recipient (it says it pools payments whose names it withholds). lib/money/private.ts decides what
 * text may be stored, and takes street addresses, phone numbers and postal codes out of names.
 * The people who are in it hold or held a public office (`mla`, `role`; lib/roles/rules.ts).
 * org.public_body: 1 a public body, 2 one of the province's own departments or funds.
 */
export const DB_FILE = process.env.CIVIC_DB ?? path.join(process.cwd(), "data", "alberta.db");

/** Raised whenever a table changes, so a file from an older version asks to be rebuilt instead of breaking a page. */
const VERSION = 10;

export const SCHEMA = `
PRAGMA user_version = ${VERSION};
CREATE TABLE org (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, city TEXT, public_body INTEGER NOT NULL,
  person_named INTEGER NOT NULL /* a small firm that may be one person's own: left out of rankings, and nameless beside a question */,
  maybe_person INTEGER NOT NULL /* its name may hold a person's, whatever its size: never sent to another site */,
  grants_cents INTEGER NOT NULL DEFAULT 0, sole_cents INTEGER NOT NULL DEFAULT 0, federal_cents INTEGER NOT NULL DEFAULT 0, paid_cents INTEGER NOT NULL DEFAULT 0,
  sole_count INTEGER NOT NULL DEFAULT 0, first_year INTEGER, last_year INTEGER);
CREATE TABLE alias (org_id INTEGER NOT NULL REFERENCES org(id), name TEXT NOT NULL, score REAL NOT NULL, records INTEGER NOT NULL);
CREATE TABLE maybe_same (a INTEGER NOT NULL REFERENCES org(id), b INTEGER NOT NULL REFERENCES org(id), score REAL NOT NULL);
CREATE TABLE contract (
  id INTEGER PRIMARY KEY, row INTEGER NOT NULL, number TEXT NOT NULL, amendment INTEGER NOT NULL /* 1 an amendment, 2 numbered as a follow-on */,
  buyer TEXT NOT NULL, org_id INTEGER REFERENCES org(id), vendor TEXT,
  start TEXT NOT NULL, end TEXT NOT NULL, cents INTEGER NOT NULL, services TEXT, reason TEXT NOT NULL, year INTEGER NOT NULL, human_services INTEGER NOT NULL,
  repeat INTEGER NOT NULL /* 1: probably an earlier row entered again; left out of totals and patterns */);
CREATE TABLE grant_total (
  org_id INTEGER NOT NULL REFERENCES org(id), ministry TEXT NOT NULL, program TEXT NOT NULL, year INTEGER NOT NULL,
  payments INTEGER NOT NULL, cents INTEGER NOT NULL, reversed_cents INTEGER NOT NULL, first TEXT, last TEXT);
CREATE TABLE rest (kind TEXT NOT NULL, ministry TEXT NOT NULL, program TEXT NOT NULL, year INTEGER NOT NULL, payments INTEGER NOT NULL, cents INTEGER NOT NULL);
CREATE TABLE paid (org_id INTEGER NOT NULL REFERENCES org(id), buyer TEXT NOT NULL, year INTEGER NOT NULL, cents INTEGER NOT NULL);
CREATE TABLE paid_other (buyer TEXT NOT NULL, year INTEGER NOT NULL, kind TEXT NOT NULL /* pooled, people, unsure or small */, cents INTEGER NOT NULL);
CREATE TABLE federal (
  id INTEGER PRIMARY KEY, org_id INTEGER REFERENCES org(id), procurement TEXT, buyer TEXT NOT NULL, date TEXT, cents INTEGER NOT NULL,
  original_cents INTEGER, amendments INTEGER NOT NULL, description TEXT, procedure TEXT, bids INTEGER);
CREATE TABLE nonprofit (
  id INTEGER PRIMARY KEY, org_id INTEGER REFERENCES org(id) /* the organisation in our records with exactly this name, if any */,
  name TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, registered TEXT, city TEXT);
CREATE TABLE corporation (
  number TEXT PRIMARY KEY, bn TEXT /* the nine digits a charity's number starts with */, name TEXT NOT NULL, second_name TEXT, law TEXT NOT NULL, status TEXT NOT NULL,
  since TEXT /* the day it came under this law: formed, merged or moved here */, filed INTEGER /* the year of its last yearly filing */, city TEXT, province TEXT) WITHOUT ROWID;
CREATE TABLE corporation_org (number TEXT NOT NULL REFERENCES corporation(number), org_id INTEGER NOT NULL REFERENCES org(id), by_name INTEGER NOT NULL /* 0: a charity joined to the organisation has its business number */);
CREATE TABLE charity (
  bn TEXT PRIMARY KEY, org_id INTEGER REFERENCES org(id) /* the organisation in our records it is, by exact name */,
  name TEXT NOT NULL, legal TEXT /* the body it is registered under, when that isn't its own name */,
  designation TEXT NOT NULL, category TEXT NOT NULL, city TEXT, province TEXT NOT NULL,
  whole INTEGER NOT NULL /* 1: its returns are here. 0: known only from gifts to or from one that is */,
  public_body INTEGER NOT NULL /* a school board, university or health body, as far as the name shows */,
  first_year INTEGER NOT NULL, last_year INTEGER NOT NULL,
  site TEXT /* the host of the website it gave, with no path: some give a page or a mailbox */,
  repeats INTEGER NOT NULL /* lines its gift lists held twice, counted once in gift */) WITHOUT ROWID;
CREATE TABLE charity_year (
  bn TEXT NOT NULL REFERENCES charity(bn), ended TEXT NOT NULL, year INTEGER NOT NULL, revenue INTEGER /* this, spent, assets and debts: null when the charity left the box empty */,
  federal INTEGER, provincial INTEGER, municipal INTEGER /* null: it gave one figure for all governments */, government INTEGER /* null: it said yes to such money and gave no amount */,
  charities INTEGER NOT NULL, receipted INTEGER NOT NULL, spent INTEGER, programs INTEGER NOT NULL, management INTEGER NOT NULL,
  fundraising INTEGER NOT NULL, gifts INTEGER NOT NULL, grants INTEGER NOT NULL /* to groups that aren't registered charities */, other_spending INTEGER NOT NULL, pay INTEGER NOT NULL, assets INTEGER, debts INTEGER,
  in_thousands INTEGER NOT NULL /* 1: a thousand times smaller than its other years, so it looks as if it was written in thousands of dollars */,
  too_high TEXT /* "revenue" or "assets": far above its other years, and nothing else in the return bears it out */,
  PRIMARY KEY (bn, ended)) WITHOUT ROWID;
CREATE TABLE gift (
  from_bn TEXT NOT NULL, to_bn TEXT, to_name TEXT /* as typed, when the number is missing or isn't a charity's */, year INTEGER NOT NULL,
  cents INTEGER NOT NULL, goods INTEGER NOT NULL, related INTEGER NOT NULL, by_name INTEGER NOT NULL /* 1: the number was missing or wrong, and only one charity has the name */,
  named_bn TEXT /* the charity the form names, when it gives to_bn's number beside it */,
  paid_out INTEGER /* the most the giver's own return says it paid out, when this gift is over one and a half times that. Left out of totals */,
  own_number INTEGER NOT NULL /* 1: the form gives the giver's own number, so it doesn't say who */,
  no_name TEXT /* why nobody is named: "list" (sent apart), "nobody" (the form doesn't say) or "person" (it may be a person's) */);
CREATE TABLE listed (
  list TEXT NOT NULL /* the source's id */, entry INTEGER NOT NULL, key TEXT NOT NULL, name TEXT NOT NULL,
  main TEXT NOT NULL /* the name it is listed under, when this row is one of its others */,
  whole TEXT NOT NULL /* what the regulation prints, when name is one half of "A and B" */) /* never joined to org: a name isn't proof */;
CREATE TABLE mla (riding TEXT PRIMARY KEY, name TEXT NOT NULL, title TEXT, party TEXT, email TEXT, phone TEXT);
CREATE TABLE role (
  id INTEGER PRIMARY KEY, person TEXT NOT NULL, source TEXT NOT NULL, given TEXT NOT NULL, surname TEXT NOT NULL, office TEXT NOT NULL, body TEXT NOT NULL, place TEXT,
  kind TEXT NOT NULL, start TEXT, start_is TEXT, "end" TEXT, end_is TEXT NOT NULL, url TEXT NOT NULL, read_on TEXT NOT NULL) /* read through lib/roles/queries.ts only */;
CREATE TABLE lead (
  id TEXT PRIMARY KEY, rule TEXT NOT NULL, org_id INTEGER REFERENCES org(id), buyer TEXT, year_from INTEGER, year_to INTEGER,
  cents INTEGER NOT NULL, strength REAL NOT NULL, facts TEXT NOT NULL, contracts TEXT NOT NULL);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export const INDEXES = `
CREATE INDEX contract_org ON contract(org_id); CREATE INDEX contract_buyer ON contract(buyer, year);
CREATE INDEX grant_org ON grant_total(org_id, year); CREATE INDEX grant_ministry ON grant_total(ministry, year); CREATE INDEX grant_program ON grant_total(program, org_id);
CREATE INDEX paid_org ON paid(org_id, year); CREATE INDEX paid_buyer ON paid(buyer, year);
CREATE INDEX federal_org ON federal(org_id); CREATE INDEX alias_org ON alias(org_id); CREATE INDEX lead_rule ON lead(rule, strength); CREATE INDEX lead_org ON lead(org_id);
CREATE INDEX nonprofit_org ON nonprofit(org_id);
CREATE INDEX charity_org ON charity(org_id);
CREATE INDEX corporation_bn ON corporation(bn); CREATE INDEX corporation_match ON corporation_org(org_id);
CREATE INDEX listed_key ON listed(key);
CREATE INDEX gift_from ON gift(from_bn);
CREATE INDEX gift_to ON gift(to_bn);
CREATE INDEX gift_named ON gift(named_bn);
CREATE INDEX maybe_a ON maybe_same(a); CREATE INDEX maybe_b ON maybe_same(b);
`;

let open: { db: DatabaseSync; file: string } | null = null;

/** The database, or null when nobody has built it with this version yet (the screens then say how). */
export function database(): DatabaseSync | null {
  // A rebuild puts a new file in the old one's place. A program left running must not go on answering from the old one.
  const stat = statSync(DB_FILE, { throwIfNoEntry: false });
  const file = stat ? `${stat.ino} ${stat.mtimeMs}` : "";
  if (open?.file === file) return open.db;
  open?.db.close();
  open = null;
  if (!stat) return null;
  const db = new DatabaseSync(DB_FILE, { readOnly: true });
  if ((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version !== VERSION) {
    db.close();
    return null;
  }
  open = { db, file };
  return db;
}
