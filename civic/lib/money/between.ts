import { database } from "./db.ts";
import { formatDate } from "../dates.ts";
import { SOUND_GRANTS } from "./known-issues.ts";
import { dollars } from "./rules.ts";

/**
 * What the public records say about two organisations at once: money that went from one to the other,
 * a register line they share, and payments they both got. Beside each it says how many others share
 * it, because that is what tells a link from a coincidence. Two firms paid by one department have as
 * much in common as 2,500 others.
 */
export interface Shared {
  kind: "gift" | "register" | "alike" | "same-day" | "program" | "department";
  text: string;
  /** What it doesn't show. */
  but: string;
  /** How a person would say the link. */
  how: string;
  /** Who is named first in `how`. */
  from: string;
  to: string;
  /** How many other organisations in the records share it. Null where that has no meaning. */
  others: number | null;
  /** What a link made from it rests on. A shared or likely name is a guess, whoever keeps the list. */
  basis: "record" | "guess";
  /** 3: money or a register line joins these two. 2: few others share it. 1: so many do that it says little. */
  strength: 1 | 2 | 3;
}
export interface Pair {
  a: { name: string; slug: string };
  b: { name: string; slug: string };
  shared: Shared[];
}

/** Six organisations make fifteen pairs, which is as much as one person can read. */
export const MOST_COMPARED = 6;
/** A program or a day shared by more than this many others isn't worth a line of its own. */
const FEW = 12;

type Value = string | number;
type Org = { id: number; name: string; slug: string };

/** Null when the records aren't built. Organisations that aren't in them are left out. */
export function between(slugs: string[]): Pair[] | null {
  const db = database();
  if (!db) return null;
  const all = <T,>(sql: string, ...values: Value[]) => db.prepare(sql).all(...values) as T[];
  const orgs = [...new Set(slugs)].slice(0, MOST_COMPARED).flatMap((slug) => all<Org>("SELECT id, name, slug FROM org WHERE slug = ?", slug));
  const pairs: Pair[] = [];
  for (let i = 0; i < orgs.length; i++) for (let j = i + 1; j < orgs.length; j++) pairs.push({ a: { name: orgs[i].name, slug: orgs[i].slug }, b: { name: orgs[j].name, slug: orgs[j].slug }, shared: compare(orgs[i], orgs[j], all) });
  return pairs;
}

/** Names a department gives to whatever has no program of its own. Sharing one means nothing. */
const CATCH_ALL = /\b(?:GENERAL|OTHER|MISC\w*|VARIOUS)\b/i;

const others = (n: number) => (n === 0 ? "No other organisation in these records did." : n === 1 ? "So did one other." : `So did ${n.toLocaleString("en-CA")} others.`);

function compare(a: Org, b: Org, all: <T>(sql: string, ...values: Value[]) => T[]): Shared[] {
  const found: Shared[] = [];
  const both = { from: a.slug, to: b.slug };

  // Gifts one charity reported giving the other. Lines our own checks don't trust are left out, as they are on the charity's page.
  for (const [giver, taker] of [[a, b], [b, a]])
    for (const g of all<{ n: number; cents: number | null; first: number; last: number; related: number }>(
      `SELECT COUNT(*) n, SUM(g.cents) cents, MIN(g.year) first, MAX(g.year) last, MAX(g.related) related FROM gift g JOIN charity f ON f.bn = g.from_bn JOIN charity t ON t.bn = g.to_bn
       WHERE f.org_id = ? AND t.org_id = ? AND g.paid_out IS NULL AND g.own_number = 0 AND g.named_bn IS NULL AND g.from_bn <> g.to_bn`,
      giver.id, taker.id,
    ))
      if (g.n > 0 && g.cents)
        found.push({ kind: "gift", from: giver.slug, to: taker.slug, how: "gave money to", text: `${giver.name} reported giving ${taker.name} ${dollars(g.cents)} ${g.first === g.last ? `in ${g.first}` : `from ${g.first} to ${g.last}`}, in ${g.n} line${g.n === 1 ? "" : "s"} of its charity returns.${g.related ? " It marked at least one as a gift to a charity it is associated with." : ""}`, but: "Charities give to each other all the time. That is what many are for.", others: null, basis: "record", strength: 3 });

  for (const c of all<{ name: string; number: string; by_name: number }>("SELECT c.name, c.number, MAX(x.by_name, y.by_name) by_name FROM corporation c JOIN corporation_org x ON x.number = c.number JOIN corporation_org y ON y.number = c.number WHERE x.org_id = ? AND y.org_id = ? ORDER BY by_name LIMIT 1", a.id, b.id))
    found.push({ kind: "register", ...both, how: "matches the same federal body as", text: `Both match one body on the federal register: ${c.name}, number ${c.number}.${c.by_name ? " The match is by name, which isn’t proof." : ""}`, basis: c.by_name ? "guess" : "record", but: "They may be one organisation under two names, or two that only share a name.", others: null, strength: 3 });

  if (all("SELECT 1 FROM maybe_same WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)", a.id, b.id, b.id, a.id).length > 0)
    found.push({ kind: "alike", ...both, how: "may be the same body as", text: "Their names are so close that they may be one organisation, written two ways.", but: "They may also be two. We kept them apart because we couldn’t tell.", others: null, basis: "guess", strength: 2 });

  // Contracts without competition from one department on one day. A change to an old contract isn't a new one, and a row whose name isn't shown still counts as somebody.
  for (const c of all<{ buyer: string; start: string; n: number; unnamed: number }>(
    `SELECT s.*, (SELECT COUNT(DISTINCT z.org_id) FROM contract z WHERE z.buyer = s.buyer AND z.start = s.start AND z.repeat = 0 AND z.amendment <> 1) n,
       (SELECT COUNT(*) FROM contract z WHERE z.buyer = s.buyer AND z.start = s.start AND z.repeat = 0 AND z.amendment <> 1 AND z.org_id IS NULL) unnamed
     FROM (SELECT buyer, start FROM contract WHERE org_id = ? AND repeat = 0 AND amendment <> 1 INTERSECT SELECT buyer, start FROM contract WHERE org_id = ? AND repeat = 0 AND amendment <> 1) s
     ORDER BY n + unnamed, s.start DESC LIMIT 2`,
    a.id, b.id,
  )) {
    const rest = c.n - 2;
    if (rest + c.unnamed > FEW) continue;
    const hidden = c.unnamed === 0 ? "" : ` ${c.unnamed} more ${c.unnamed === 1 ? "contract" : "contracts"} it started that day ${c.unnamed === 1 ? "has" : "have"} no name shown here.`;
    found.push({ kind: "same-day", ...both, how: "got a contract the same day as", text: `${c.buyer} started a contract without competition with each of them on ${formatDate(c.start)}. ${others(rest)}${hidden}`, but: "Contracts often start on the first of a month, or for one project.", others: rest + c.unnamed, basis: "record", strength: 2 });
  }

  // A program keeps its name when its department is renamed or split, so everyone who ever got it is counted, whichever department paid.
  for (const g of all<{ program: string; ministries: number; ministry: string; n: number }>(
    `SELECT s.program, COUNT(DISTINCT z.ministry) ministries, MIN(z.ministry) ministry, COUNT(DISTINCT z.org_id) n
     FROM (SELECT program FROM grant_total WHERE org_id = ? AND ${SOUND_GRANTS} INTERSECT SELECT program FROM grant_total WHERE org_id = ? AND ${SOUND_GRANTS}) s JOIN grant_total z ON z.program = s.program
     GROUP BY s.program ORDER BY n, s.program`,
    a.id, b.id,
  )
    .filter((g) => g.n - 2 <= FEW && !CATCH_ALL.test(g.program))
    .slice(0, 2))
    found.push({ kind: "program", ...both, how: "got money from the same small program as", text: `Both got grants from “${g.program}”${g.ministries === 1 ? ` (${g.ministry})` : ""}. ${others(g.n - 2)}`, but: "A small program may only have a few bodies that qualify.", others: g.n - 2, basis: "record", strength: 2 });

  // One line on what they share with everybody, so its absence isn't taken for our having missed it.
  const [paid] = all<{ buyer: string; n: number }>(
    "SELECT x.buyer, (SELECT COUNT(DISTINCT z.org_id) FROM paid z WHERE z.buyer = x.buyer) n FROM (SELECT DISTINCT buyer FROM paid WHERE org_id = ?) x JOIN (SELECT DISTINCT buyer FROM paid WHERE org_id = ?) y ON y.buyer = x.buyer ORDER BY n, x.buyer LIMIT 1",
    a.id, b.id,
  );
  if (paid) found.push({ kind: "department", ...both, how: "was paid by the same department as", text: `Both were paid by ${paid.buyer}. ${others(paid.n - 2)}`, but: paid.n - 2 > FEW ? "With that many, it says nothing about these two." : "Few suppliers may do that kind of work.", others: paid.n - 2, basis: "record", strength: paid.n - 2 > FEW ? 1 : 2 });
  return found.sort((x, y) => y.strength - x.strength);
}
