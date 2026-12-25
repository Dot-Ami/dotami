import { createHash } from "node:crypto";

import { MONEY_STARTS, lastDay, type PartDate, type Role, type RoleKind } from "./rules.ts";

/**
 * Takes public offices out of the official pages and files, in memory, so nothing else on them is
 * ever saved: a member's page also holds a biography, photos, addresses and phone numbers, and the
 * trustee file also names everyone who lost. Each reader picks the fields it wants by name, and
 * stops when a page no longer looks the way it did, because a table quietly misread would put an
 * office beside the wrong name.
 */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", eacute: "é", egrave: "è" };
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, decimal, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : decimal ? String.fromCodePoint(Number(decimal)) : (ENTITIES[name.toLowerCase()] ?? all)))
    .replace(/\s+/g, " ")
    .trim();

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2019-May-21", "2024-Oct" or "2015". */
export function assemblyDate(raw: string): PartDate | null {
  const m = /^(\d{4})(?:-([A-Z][a-z]{2})(?:-(\d{2}))?)?$/.exec(raw.trim());
  const month = m?.[2] ? MONTHS.indexOf(m[2]) + 1 : null;
  if (!m || month === 0) return null;
  return [m[1], month && String(month).padStart(2, "0"), m[3]].filter(Boolean).join("-");
}

const MEMBERS = "https://www.assembly.ab.ca/members/members-of-the-legislative-assembly";
export const listUrl = (legislature: number) => `${MEMBERS}?legl=${legislature}`;
/** Written the way the Assembly's own links are, `legl` and all. */
export const memberUrl = (id: string) => `${MEMBERS}/member-information?mid=${id}&legl=31&from=mla_home`;
const MEMBER_LINK = /member-information\?mid=(\d{4})[^"]*">([^<]*)<\/a>/g;

/** The legislatures since the money records start: the 28th sat until May 2015. One missing would quietly drop everyone who served only then. */
export function legislatures(html: string): number[] {
  const found = [...new Set([...html.matchAll(/\?legl=(\d+)#m/g)].map((m) => Number(m[1])))].filter((n) => n >= 28).sort((a, b) => a - b);
  if (found.length < 4 || found.some((n, i) => n !== 28 + i)) throw new Error("the Assembly's list of legislatures has changed");
  return found;
}

/** Member ids on one legislature's page. A page with nobody on it is a notice or a changed page, not an empty legislature. */
export function memberIds(html: string): string[] {
  const ids = [...new Set([...html.matchAll(MEMBER_LINK)].map((m) => m[1]))];
  if (ids.length === 0) throw new Error("a page of the Assembly's members names nobody");
  return ids;
}

/** Names by member id, from the page that lists everyone, where surname and given names have a column each. */
export function memberNames(html: string): Map<string, { surname: string; given: string }> {
  const names = new Map<string, { surname: string; given: string }>();
  if (!/<th[^>]*>Last Name<\/th>\s*<th[^>]*>First Name<\/th>/.test(html)) throw new Error("the Assembly's list of members has changed");
  for (const [, id, surname, given] of html.matchAll(/member-information\?mid=(\d{4})[^"]*">([^<]*)<\/a>\s*<\/td>\s*<td>([^<]*)<\/td>/g)) names.set(id, { surname: text(surname), given: text(given) });
  return names;
}

const TABLES = {
  mla_dos: ["Start", "End", "Total", "Note"],
  mla_cec: ["Date", "Type", "Party", "Constituency", "Result", "Legislature"],
  mla_or: ["Start", "End", "Type", "Position"],
} as const;

/**
 * One of a member page's tables. Cells are read one after another from the start of each row, and a
 * row must hold exactly the labels expected, so a row can't run on into the next table's dates.
 */
function table<T extends keyof typeof TABLES>(html: string, name: T): Record<(typeof TABLES)[T][number], string>[] {
  const labels: readonly string[] = TABLES[name];
  const at = html.indexOf(`<div id="${name}">`);
  if (at < 0) throw new Error(`the page has no ${name} table`);
  const cell = /\s*<div class="col\d+"><span class="label">([^<]*)<\/span><span class="data">((?:(?!<\/span>)[\s\S])*)<\/span><\/div>/y;
  const rows = [...html.matchAll(new RegExp(`<div class="${name} mla_table">`, "g"))];
  const inAll = [...html.matchAll(/class="([^"]*)"/g)].map(([, names]) => names.split(/\s+/)).filter((names) => names.includes(name) && names.includes("mla_table") && !names.includes("th")).length; // "th" is the headings
  if (inAll !== rows.length) throw new Error(`the ${name} table has ${inAll} rows and only ${rows.length} look the way they did`);
  return rows.map((m) => {
    const cells: [string, string][] = [];
    cell.lastIndex = m.index + m[0].length;
    for (let c = cell.exec(html); c; c = cell.exec(html)) cells.push([text(c[1]), text(c[2])]);
    if (cells.map(([label]) => label).join() !== labels.join()) throw new Error(`a row of ${name} doesn't look the way it did (${cells.length} cells)`);
    return Object.fromEntries(cells) as Record<(typeof TABLES)[T][number], string>;
  });
}

const KINDS: Record<string, RoleKind> = { "Executive Council": "cabinet", "Legislative Assembly": "assembly", Opposition: "opposition" };

/** One member's seat and offices since the money records start. Elections lost, committees and everything else on the page are left there. */
export function memberRoles(html: string, id: string, name: { surname: string; given: string }): Role[] {
  const service = table(html, "mla_dos");
  if (service.length === 0) throw new Error(`member ${id}: no dates of service on the page`);
  const won = table(html, "mla_cec").filter((e) => e.Result === "Elected").map((e) => ({ date: assemblyDate(e.Date) ?? "", riding: e.Constituency }));
  const base = { ...name, person: `ab-offices:${id}`, source: "ab-offices", url: memberUrl(id) };
  const dates = (row: { Start: string; End: string }) => {
    const [start, end] = [assemblyDate(row.Start), assemblyDate(row.End)];
    if (!start || (!end && row.End !== "Current")) throw new Error(`member ${id}: a date can't be read (${row.Start} to ${row.End})`);
    return { start, startIs: "started" as const, end, endIs: end ? ("ended" as const) : ("current" as const) };
  };
  const seats = service.map((row): Role => {
    const when = dates(row);
    const ridings = won.filter((e) => e.date >= when.start && (!when.end || e.date <= when.end)).map((e) => e.riding);
    return { ...base, ...when, office: "Member of the Legislative Assembly (MLA)", body: "Legislative Assembly of Alberta", place: [...new Set(ridings)].join("; ") || null, kind: "assembly" };
  });
  const offices = table(html, "mla_or").map((row): Role => {
    const kind = KINDS[row.Type] ?? "assembly";
    // A renamed heading would file a minister where "who was the minister?" doesn't look.
    if (kind === "assembly" && /^(?:associate )?minister (?:of|without|responsible)\b|^president of (?:the executive council|treasury board)\b|^premier\b/i.test(row.Position)) throw new Error(`member ${id}: a cabinet post is under a heading this reader doesn't know (${row.Type})`);
    return { ...base, ...dates(row), office: row.Position, body: kind === "cabinet" ? "Alberta cabinet (Executive Council)" : "Legislative Assembly of Alberta", place: null, kind };
  });
  return [...seats, ...offices].filter((r) => r.office && (r.endIs === "current" || lastDay(r.end!) >= MONEY_STARTS));
}

/** A name for someone the source gives no number: the same person in the same body gets the same one each time. */
const personKey = (source: string, ...parts: string[]) => `${source}:${createHash("sha256").update(parts.join("|").toLowerCase()).digest("hex").slice(0, 12)}`;

/** School trustees marked as elected. Everyone else in the file lost, and is dropped here. */
export function trusteeRoles(rows: string[][], { source, elected, page }: { source: string; elected: PartDate; page: string }): Role[] {
  const heading = rows.findIndex((r) => r.some((c) => /^last name$/i.test(c.trim())));
  const at = (name: RegExp) => rows[heading]?.findIndex((c) => name.test(c.trim())) ?? -1;
  const [board, ward, given, surname, won] = [/^authority name$/i, /^ward/i, /^first name$/i, /^last name$/i, /^elected$/i].map(at);
  if (Math.min(board, ward, given, surname, won) < 0) throw new Error(`${source}: the columns have changed`);
  return rows.slice(heading + 1).flatMap((r) => {
    const cell = (i: number) => (r[i] ?? "").replace(/\s+/g, " ").trim();
    if (cell(won).toUpperCase() !== "Y" || !cell(surname) || !cell(given)) return [];
    return [{ person: personKey(source, cell(given), cell(surname), cell(board)), source, given: cell(given), surname: cell(surname), office: "School trustee", body: cell(board), place: cell(ward) || null, kind: "trustee" as const, start: elected, startIs: "elected" as const, end: null, endIs: "listed" as const, url: page }];
  });
}

const OFFICES: Record<string, string> = { MP: "Member of Parliament (MP)", Mayor: "Mayor", Councillor: "Councillor", Reeve: "Reeve", "Deputy Mayor": "Deputy Mayor" };

/** Alberta's MPs, or one council, from Represent. It gives no dates, only who it lists now. `page` is the link for someone it gives no secure page for. */
export function representRoles(json: string, source: string, page: string): Role[] {
  const { objects, meta } = JSON.parse(json) as { objects: Record<string, unknown>[]; meta?: { next?: string | null } };
  if (!Array.isArray(objects) || objects.length === 0 || meta?.next) throw new Error(`${source}: Represent's answer isn't the whole list`);
  return objects.flatMap((o) => {
    const s = (key: string) => (typeof o[key] === "string" ? (o[key] as string).replace(/\s+/g, " ").trim() : "");
    const office = OFFICES[s("elected_office")];
    if (!office) throw new Error(`${source}: an office this reader doesn't know`);
    if (s("elected_office") === "MP" && !/\/boundaries\/[^/]+\/48\d+\/?$/.test(String((o.related as { boundary_url?: string } | undefined)?.boundary_url ?? ""))) return [];
    // The person's own official page when the list gives one, otherwise the list it was read from. Never a personal site.
    const url = [s("url"), s("source_url")].find((u) => /^https:\/\//.test(u)) ?? page;
    if (!s("last_name") || !s("first_name")) throw new Error(`${source}: someone is listed without a first or a last name`);
    const mp = office.startsWith("Member of Parliament");
    const body = s("representative_set_name").replace(/ No 1\b/, " No. 1");
    // "Lethbridge" as a ward of Lethbridge says nothing.
    const place = s("district_name") && !body.startsWith(s("district_name")) ? s("district_name") : null;
    return [{ person: personKey(source, s("first_name"), s("last_name"), s("representative_set_name")), source, given: s("first_name"), surname: s("last_name"), office, body, place, kind: mp ? ("parliament" as const) : ("council" as const), start: null, startIs: null, end: null, endIs: "listed" as const, url }];
  });
}
