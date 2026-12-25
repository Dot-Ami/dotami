import { existsSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";

import { CORPORATION_SOURCES, KEPT_ELSEWHERE, readCorporation } from "../lib/money/corporations.ts";
import { readCsv } from "../lib/money/csv.ts";
import { withoutAddress } from "../lib/money/private.ts";
import { calm } from "../lib/money/names.ts";
import { companyKeys, sameCompany } from "../lib/money/registers.ts";
import { townName } from "./charities.ts";

export interface CorporationCounts {
  /** Every body in the files. */
  read: number;
  /** Those kept, because they are in our records too. */
  kept: number;
  /** Organisations in the payment records with the same name as one of them. */
  organisations: number;
  /** Charities with the business number of one of them. A large body's branches share it. */
  charities: number;
}

interface Options {
  db: DatabaseSync;
  /** The path of a source's file. */
  file: (id: string) => string;
  /** Every spelling of every organisation that may be looked up. A small firm that may be one person's own isn't here. */
  spellings: { id: number; name: string }[];
}

/** The register's own name for a body, whole. */
const shown = (name: string) => calm(withoutAddress(name) || name);

/** Keeps the federal bodies that are in our records, by a charity's business number or by name (`sameCompany`). */
export async function loadCorporations({ db, file, spellings }: Options): Promise<CorporationCounts> {
  const byKey = new Map<string, { id: number; name: string }[]>();
  for (const s of spellings) for (const key of companyKeys(s.name)) (byKey.get(key) ?? byKey.set(key, []).get(key)!).push(s);
  // A charity's number is its body's business number with "RR0001" after it.
  const charities = new Map<string, { bn: string; org_id: number | null }[]>();
  for (const c of db.prepare("SELECT bn, org_id FROM charity").all() as { bn: string; org_id: number | null }[]) {
    const root = c.bn.slice(0, 9);
    (charities.get(root) ?? charities.set(root, []).get(root)!).push(c);
  }
  const mayLookUp = new Set(spellings.map((s) => s.id));

  // A body that closes between two downloads can be in an older file as open and in a newer one as closed. The closed files are read last, and win.
  const insert = db.prepare("INSERT OR REPLACE INTO corporation VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const insertMatch = db.prepare("INSERT INTO corporation_org VALUES (?, ?, ?)");
  const forget = db.prepare("DELETE FROM corporation_org WHERE number = ?");
  const counts: CorporationCounts = { read: 0, kept: 0, organisations: 0, charities: 0 };
  const [kept, found, joined] = [new Set<string>(), new Set<number>(), new Set<string>()];
  for (const source of CORPORATION_SOURCES) {
    if (!existsSync(file(source.id))) continue;
    for await (const row of readCsv(file(source.id))) {
      const c = readCorporation(row);
      if (!c) continue;
      counts.read += 1;
      if (c.law === KEPT_ELSEWHERE) continue;
      const numbered = (c.bn !== null && charities.get(c.bn)) || [];
      const byNumber = new Set(numbered.flatMap((h) => (h.org_id !== null && mayLookUp.has(h.org_id) ? [h.org_id] : [])));
      const byName = new Set(c.names.flatMap((name) => companyKeys(name).flatMap((key) => byKey.get(key) ?? []).filter((s) => sameCompany(s.name, name)).map((s) => s.id)));
      if (numbered.length === 0 && byName.size === 0) continue;
      if (kept.has(c.number)) forget.run(c.number);
      kept.add(c.number);
      for (const h of numbered) joined.add(h.bn);
      const [name, second] = c.names.map(shown);
      insert.run(c.number, c.bn, name, second && second !== name ? second : null, c.law, c.status, c.since, c.filed, c.city && townName(c.city), c.province);
      for (const id of new Set([...byNumber, ...byName])) {
        insertMatch.run(c.number, id, Number(!byNumber.has(id)));
        found.add(id);
      }
    }
  }
  counts.kept = kept.size;
  counts.organisations = found.size;
  counts.charities = joined.size;
  return counts;
}
