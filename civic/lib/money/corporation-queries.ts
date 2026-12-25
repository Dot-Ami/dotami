import { corporationKind, corporationPage, corporationStatus, datesBeside, firstPaid, reportsControl } from "./corporations.ts";
import { database } from "./db.ts";
import { SOUND_GRANTS } from "./known-issues.ts";

/** What the pages, the API and Claude's tools read about bodies on the federal register. */
interface Row {
  number: string;
  name: string;
  second_name: string | null;
  law: string;
  status: string;
  since: string | null;
  filed: number | null;
  city: string | null;
  province: string | null;
}
export interface FederalBody extends Omit<Row, "second_name"> {
  secondName: string | null;
  /** Its law, in plain words. */
  kind: string;
  /** Its status, in plain words. */
  says: string;
  /** It is still open on paper. Null for a status we don't know. */
  stands: boolean | null;
  /** The official page: directors, filings, earlier names and the day of each certificate. */
  page: string;
  /** Business companies have to report who really controls them, and part of that is public on the page. */
  reportsControl: boolean;
  /** Joined by name alone, which isn't proof. False: it has the charity's business number. */
  byName: boolean;
  /** What its dates say beside the first money here, when that is worth a look. Said of the first one only: the rest are mostly from before a merger. */
  dates: string | null;
}

const COLUMNS = "c.number, c.name, c.second_name, c.law, c.status, c.since, c.filed, c.city, c.province";
/** Open before closed, newest before older. */
const ORDER = "c.status LIKE 'Active%' DESC, c.since DESC, c.number";
const describe = ({ second_name, ...c }: Row) => ({ ...c, secondName: second_name, kind: corporationKind(c.law), ...corporationStatus(c.status), page: corporationPage(c.number), reportsControl: reportsControl(c.law) });

/** The first payment or contract on record. */
function firstOf(orgId: number) {
  const { dated, book } = database()!
    .prepare(
      `SELECT (SELECT MIN(d) FROM (SELECT MIN(start) d FROM contract WHERE org_id = :id AND repeat = 0 UNION ALL SELECT MIN(first) FROM grant_total WHERE org_id = :id AND cents > 0 AND ${SOUND_GRANTS}
         UNION ALL SELECT MIN(date) FROM federal WHERE org_id = :id)) dated, (SELECT MIN(year) FROM paid WHERE org_id = :id) book`,
    )
    .get({ id: orgId }) as { dated: string | null; book: number | null };
  return firstPaid(dated, book);
}

/** Federal bodies that may be this organisation. First those with its charity's business number, then those with its name. */
export function corporationsOf(orgId: number): FederalBody[] {
  const rows = (database()?.prepare(`SELECT ${COLUMNS}, m.by_name FROM corporation_org m JOIN corporation c ON c.number = m.number WHERE m.org_id = ? ORDER BY m.by_name, ${ORDER}`).all(orgId) ?? []) as unknown as (Row & { by_name: number })[];
  if (rows.length === 0) return [];
  const first = firstOf(orgId);
  const before = rows.slice(1).some((r) => r.since !== null && first !== null && r.since <= first.day);
  return rows.map(({ by_name, ...row }, i) => {
    const c = describe(row);
    const byName = by_name === 1;
    return { ...c, byName, dates: i === 0 ? datesBeside({ ...c, byName }, first, before) : null };
  });
}

/** Federal bodies with a charity's business number, which its charity number starts with. A merger can leave several. */
export const corporationsNumbered = (charity: string): FederalBody[] =>
  ((database()?.prepare(`SELECT ${COLUMNS} FROM corporation c WHERE c.bn = ? ORDER BY ${ORDER}`).all(charity.slice(0, 9)) ?? []) as unknown as Row[]).map((row) => ({ ...describe(row), byName: false, dates: null }));
