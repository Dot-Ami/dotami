import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * The built data, one SQLite file on this computer (data/alberta.db), made by `npm run data`. The
 * app opens it read-only. Money is in whole cents. Private people are not in it: their payments
 * are only in `people`, added up by program and year (lib/money/recipient-kind.ts says why).
 * `small` holds organisations under the naming floor, and `unnamed` the rows where the
 * government's file gives no recipient (it says it pools payments whose names it withholds). Street addresses are never stored.
 */
export const DB_FILE = process.env.CIVIC_DB ?? path.join(process.cwd(), "data", "alberta.db");

export const SCHEMA = `
CREATE TABLE org (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, city TEXT, public_body INTEGER NOT NULL, person_named INTEGER NOT NULL,
  grants_cents INTEGER NOT NULL DEFAULT 0, sole_cents INTEGER NOT NULL DEFAULT 0, federal_cents INTEGER NOT NULL DEFAULT 0,
  sole_count INTEGER NOT NULL DEFAULT 0, first_year INTEGER, last_year INTEGER);
CREATE TABLE alias (org_id INTEGER NOT NULL REFERENCES org(id), name TEXT NOT NULL, score REAL NOT NULL, records INTEGER NOT NULL);
CREATE TABLE maybe_same (a INTEGER NOT NULL REFERENCES org(id), b INTEGER NOT NULL REFERENCES org(id), score REAL NOT NULL);
CREATE TABLE contract (
  id INTEGER PRIMARY KEY, row INTEGER NOT NULL, number TEXT NOT NULL, base TEXT, amendment INTEGER NOT NULL /* 1 an amendment, 2 numbered as a follow-on */,
  buyer TEXT NOT NULL, org_id INTEGER REFERENCES org(id), vendor TEXT, city TEXT,
  start TEXT NOT NULL, end TEXT NOT NULL, cents INTEGER NOT NULL, services TEXT, reason TEXT NOT NULL, year INTEGER NOT NULL, human_services INTEGER NOT NULL);
CREATE TABLE grant_total (
  org_id INTEGER NOT NULL REFERENCES org(id), ministry TEXT NOT NULL, program TEXT NOT NULL, year INTEGER NOT NULL,
  payments INTEGER NOT NULL, cents INTEGER NOT NULL, reversed_cents INTEGER NOT NULL, first TEXT, last TEXT);
CREATE TABLE people (ministry TEXT NOT NULL, program TEXT NOT NULL, year INTEGER NOT NULL, payments INTEGER NOT NULL, cents INTEGER NOT NULL);
CREATE TABLE small (ministry TEXT NOT NULL, program TEXT NOT NULL, year INTEGER NOT NULL, payments INTEGER NOT NULL, cents INTEGER NOT NULL);
CREATE TABLE unnamed (ministry TEXT NOT NULL, program TEXT NOT NULL, year INTEGER NOT NULL, payments INTEGER NOT NULL, cents INTEGER NOT NULL);
CREATE TABLE federal (
  id INTEGER PRIMARY KEY, org_id INTEGER REFERENCES org(id), procurement TEXT, buyer TEXT NOT NULL, date TEXT, cents INTEGER NOT NULL,
  original_cents INTEGER, amendments INTEGER NOT NULL, description TEXT, procedure TEXT, bids INTEGER);
CREATE TABLE mla (riding TEXT PRIMARY KEY, name TEXT NOT NULL, title TEXT, party TEXT, email TEXT, phone TEXT);
CREATE TABLE lead (
  id TEXT PRIMARY KEY, rule TEXT NOT NULL, org_id INTEGER REFERENCES org(id), buyer TEXT, year_from INTEGER, year_to INTEGER,
  cents INTEGER NOT NULL, strength REAL NOT NULL, facts TEXT NOT NULL, contracts TEXT NOT NULL);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export const INDEXES = `
CREATE INDEX contract_org ON contract(org_id); CREATE INDEX contract_buyer ON contract(buyer, year); CREATE INDEX contract_base ON contract(base);
CREATE INDEX grant_org ON grant_total(org_id, year); CREATE INDEX grant_ministry ON grant_total(ministry, year);
CREATE INDEX federal_org ON federal(org_id); CREATE INDEX alias_org ON alias(org_id); CREATE INDEX lead_rule ON lead(rule, strength); CREATE INDEX lead_org ON lead(org_id);
CREATE INDEX maybe_a ON maybe_same(a); CREATE INDEX maybe_b ON maybe_same(b);
`;

let open: DatabaseSync | null = null;

/** The database, or null when nobody has built it yet (the screens then say how). */
export function database(): DatabaseSync | null {
  if (open) return open;
  if (!existsSync(DB_FILE)) return null;
  open = new DatabaseSync(DB_FILE, { readOnly: true });
  return open;
}
