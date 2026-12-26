/**
 * One person's case: what they saw, what they were told, what a record shows, and how it joins up.
 * Everything here is plain data and pure functions. It is kept in the browser (store.ts), and no part
 * of it is ever sent to the server.
 *
 * Two rules shape it. Every card and every link says how it is known, so a guess can't pass for a
 * fact. And nobody is scored or ranked: a case is about what happened, and a witness or a victim can
 * have as many links as anyone else.
 */
export type Kind = "person" | "organisation" | "place" | "event" | "note" | "record" | "file";
export const KINDS: Record<Kind, { name: string; many: string; hint: string }> = {
  event: { name: "Event", many: "Events", hint: "Something that happened, on a day" },
  person: { name: "Person", many: "People", hint: "A name, or “man in the grey jacket”" },
  organisation: { name: "Organisation", many: "Organisations", hint: "A company, charity or office" },
  place: { name: "Place", many: "Places", hint: "Where something happened" },
  note: { name: "Note", many: "Notes", hint: "What you saw, heard or were told" },
  record: { name: "Record", many: "Records", hint: "A paper, page or public record" },
  file: { name: "Photo or video", many: "Photos and videos", hint: "" },
};
/** The kinds a person writes. A file's card is made from the file itself (cards.ts). */
export const WRITTEN = ["event", "person", "organisation", "place", "note", "record"] as const satisfies Kind[];
/** Who, what and where, as against the things that show it. */
export const isSubject = (kind: Kind) => kind === "person" || kind === "organisation" || kind === "place";

export type Basis = "saw" | "record" | "told" | "guess";
export const BASES: Record<Basis, { name: string; short: string }> = {
  saw: { name: "I saw or heard it myself", short: "Seen" },
  record: { name: "A record, photo or video shows it", short: "On record" },
  told: { name: "Someone told me", short: "Told" },
  guess: { name: "I think so, but can’t show it yet", short: "Guess" },
};
/** The weakest of several: a chain is only as good as its worst link. */
const ORDER: Basis[] = ["saw", "record", "told", "guess"];
export const weakest = (all: Basis[]): Basis => ORDER[Math.max(0, ...all.map((b) => ORDER.indexOf(b)))];
export const isFirm = (basis: Basis) => basis === "saw" || basis === "record";

export type Role = "" | "reported" | "harmed" | "witness" | "there";
export const ROLES: Record<Role, string> = {
  "": "I don’t know yet",
  reported: "The person I’m reporting",
  harmed: "Someone who may have been harmed",
  witness: "Someone who saw it or told me",
  there: "Someone who was there",
};

export interface Card {
  id: string;
  kind: Kind;
  title: string;
  text: string;
  /** Other names or spellings. */
  also: string[];
  /** "2026-12-23", or empty. */
  day: string;
  /** "14:30", or empty. */
  time: string;
  /** The last day, for something that ran on. */
  until: string;
  /** The day is a best guess. */
  roughly: boolean;
  where: string;
  basis: Basis;
  /** Who told them, or where the paper came from. */
  source: string;
  link: string;
  role: Role;
  /** For a person: how they know it is this person. */
  sure: string;
  /** What the public records on this computer said, on the day they were read. */
  records: { slug: string; read: string; facts: string[] } | null;
  made: string;
  changed: string;
}

export interface Tie {
  id: string;
  from: string;
  to: string;
  /** In the person's words: "works for", "was at", "is named in". */
  how: string;
  basis: Basis;
  /** The cards that show it. */
  proof: string[];
  note: string;
  made: string;
  changed: string;
}

export type Mark = "for" | "against";
/** One way to explain it all, and what each piece says about it. */
export interface Idea {
  id: string;
  text: string;
  /** An ordinary reason, with nobody doing wrong. */
  ordinary: boolean;
  marks: Record<string, Mark>;
  made: string;
}

export type JobState = "todo" | "asked" | "done" | "wall";
export const JOB_STATES: Record<JobState, string> = { todo: "To do", asked: "Asked, waiting", wall: "Hit a wall", done: "Done" };
export interface Job {
  id: string;
  text: string;
  state: JobState;
  answer: string;
  /** The cards it names, when the app wrote it. If one is kept out of the file for police, so is this. */
  about?: string[];
  made: string;
}

export interface CaseDoc {
  version: 1;
  id: string;
  title: string;
  /** What they are trying to find out. */
  asking: string;
  made: string;
  changed: string;
  /** Goes up by one with every change. */
  rev: number;
  /** The change a backup was last saved at. */
  backedUp: { at: string; rev: number } | null;
  cards: Record<string, Card>;
  ties: Record<string, Tie>;
  ideas: Record<string, Idea>;
  jobs: Record<string, Job>;
  /** Possible links the person said no to, so they aren't asked again. */
  passed: Record<string, true>;
  /** Cards kept out of the file for police. */
  out: Record<string, true>;
  /** Where the person put a card on the map. */
  spots: Record<string, { x: number; y: number }>;
}

/** Far past what one person can follow, and small enough to draw. */
export const MOST = { cards: 400, ties: 1500, ideas: 8, jobs: 300, names: 40 };

/** How many changes the last backup doesn't have. */
export const sinceBackup = (doc: CaseDoc) => Math.max(0, doc.rev - (doc.backedUp?.rev ?? 0));

export const newCase = (id: string, title: string, asking: string, now: string): CaseDoc => ({
  version: 1, id, title: title.trim() || "My case", asking: asking.trim(), made: now, changed: now, rev: 0, backedUp: null, cards: {}, ties: {}, ideas: {}, jobs: {}, passed: {}, out: {}, spots: {},
});

/** A card that doesn't say how it is known is a guess, never something seen. */
export const newCard = (id: string, kind: Kind, now: string, given: Partial<Card> = {}): Card => ({
  id, kind, title: "", text: "", also: [], day: "", time: "", until: "", roughly: false, where: "", basis: "guess", source: "", link: "", role: "", sure: "", records: null, made: now, changed: now, ...given,
});

export const newTie = (id: string, from: string, to: string, how: string, basis: Basis, now: string, given: Partial<Tie> = {}): Tie => ({ id, from, to, how, basis, proof: [], note: "", made: now, changed: now, ...given });

/** Two cards joined twice in the same words is one link. */
export const sameTie = (a: Pick<Tie, "from" | "to">, b: Pick<Tie, "from" | "to">) => (a.from === b.from && a.to === b.to) || (a.from === b.to && a.to === b.from);

/** Takes a card out, and everything that pointed at it. */
export function withoutCard(doc: CaseDoc, id: string): CaseDoc {
  const drop = <T,>(all: Record<string, T>, keep: (key: string, value: T) => boolean) => Object.fromEntries(Object.entries(all).filter(([k, v]) => keep(k, v)));
  return {
    ...doc,
    cards: drop(doc.cards, (k) => k !== id),
    ties: Object.fromEntries(Object.entries(doc.ties).filter(([, t]) => t.from !== id && t.to !== id).map(([k, t]) => [k, t.proof.includes(id) ? { ...t, proof: t.proof.filter((p) => p !== id) } : t])),
    ideas: Object.fromEntries(Object.entries(doc.ideas).map(([k, i]) => [k, id in i.marks ? { ...i, marks: drop(i.marks, (m) => m !== id) } : i])),
    out: drop(doc.out, (k) => k !== id),
    spots: drop(doc.spots, (k) => k !== id),
  };
}

// --- History ---------------------------------------------------------------------------------------

/** The parts of a case that history follows. Where one card sits on the map isn't followed: nobody wants to undo a drag. */
const FOLLOWED = ["cards", "ties", "ideas", "jobs", "passed", "out"] as const;
type Part = (typeof FOLLOWED)[number];
export type Patch = { part: Part; id: string; before: unknown; after: unknown } | { part: "about"; id: "title" | "asking"; before: string; after: string } | { part: "spots"; id: "all"; before: CaseDoc["spots"]; after: null };

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** What changed between two versions, entry by entry, so it can be shown and taken back. */
export function changes(before: CaseDoc, after: CaseDoc): Patch[] {
  const found: Patch[] = [];
  for (const id of ["title", "asking"] as const) if (before[id] !== after[id]) found.push({ part: "about", id, before: before[id], after: after[id] });
  for (const part of FOLLOWED) {
    const [was, is] = [before[part] as Record<string, unknown>, after[part] as Record<string, unknown>];
    if (was === is) continue;
    for (const id of new Set([...Object.keys(was), ...Object.keys(is)])) if (!same(was[id], is[id])) found.push({ part, id, before: was[id] ?? null, after: is[id] ?? null });
  }
  // A map cleared to be drawn afresh is one thing to take back: someone may have spent an hour on it.
  if (Object.keys(before.spots).length > 0 && Object.keys(after.spots).length === 0) found.push({ part: "spots", id: "all", before: before.spots, after: null });
  return found;
}

/** Takes a change back. Null when something in it has been changed again since, because putting the old words back would lose the new ones. */
export function takeBack(doc: CaseDoc, patches: Patch[]): CaseDoc | null {
  const next = { ...doc };
  for (const p of patches) {
    if (p.part === "about") {
      if (next[p.id] !== p.after) return null;
      next[p.id] = p.before;
      continue;
    }
    if (p.part === "spots") {
      next.spots = { ...next.spots, ...p.before }; // Cards made since keep the place they were given.
      continue;
    }
    const all = { ...(next[p.part] as Record<string, unknown>) };
    if (!same(all[p.id] ?? null, p.after)) return null;
    if (p.before === null) delete all[p.id];
    else all[p.id] = p.before;
    (next as Record<Part, unknown>)[p.part] = all;
  }
  return next;
}

// --- Reading one back ------------------------------------------------------------------------------

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, most: number) => (typeof v === "string" ? v.slice(0, most) : "");
const oneOf = <T extends string>(v: unknown, all: Record<T, unknown>, or: T): T => (typeof v === "string" && Object.hasOwn(all, v) ? (v as T) : or);
/** Ids are ours, and are used as keys. Anything else, such as "__proto__", is refused. */
const ID = /^[0-9a-z][0-9a-z:-]{0,79}$/i;
export const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
export const isTime = (v: unknown): v is string => typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const moment = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : "1970-01-01T00:00:00.000Z");
export const LONGEST = { title: 120, text: 6000, where: 200, source: 300, how: 80, note: 600, sure: 400, asking: 500, link: 2000, job: 1000, idea: 300 };

/** A web address a person can press, or a page of this site. Never "javascript:". One that is too long is refused, because half an address goes nowhere. */
export const safeLink = (v: unknown): string => (typeof v === "string" && v.length <= LONGEST.link && (/^https?:\/\/[^\s"'<>]+$/i.test(v) || /^\/(?!\/)[^\s"'<>\\]*$/.test(v)) ? v : "");
/** An address as people write one, "www.example.ca/page", made whole. Empty when it isn't an address at all. */
export const wholeLink = (typed: string): string => safeLink(typed.trim()) || (/^[\p{L}\d-]+(?:\.[\p{L}\d-]+)+(?:[:/?#]|$)/u.test(typed.trim()) ? safeLink(`https://${typed.trim()}`) : "");

function entries<T>(v: unknown, most: number, read: (raw: Raw, id: string) => T | null): Record<string, T> {
  if (!isObject(v)) return {};
  const found: Record<string, T> = {};
  let left = most;
  for (const [id, raw] of Object.entries(v)) {
    if (left === 0) break;
    const one = isId(id) && isObject(raw) ? read(raw, id) : null;
    if (one === null) continue;
    found[id] = one;
    left -= 1;
  }
  return found;
}
const ticks = (v: unknown, most: number): Record<string, true> => (isObject(v) ? Object.fromEntries(Object.keys(v).filter((k) => k.length <= 400 && k !== "__proto__" && v[k] === true).slice(0, most).map((k) => [k, true as const])) : {});

/**
 * Reads a case from a backup, which may be damaged or made by someone else. Only known fields come
 * through, each cut to size, and a link to a card that isn't there is dropped. `files` are the ids of
 * the photos and videos that came with it.
 */
export function readCase(raw: unknown, files: ReadonlySet<string> = new Set()): CaseDoc | null {
  if (!isObject(raw) || raw.version !== 1 || !isId(raw.id)) return null;
  const cards = entries<Card>(raw.cards, MOST.cards, (c, id) => {
    const kind = oneOf<Kind>(c.kind, KINDS, "note");
    const records = isObject(c.records) && typeof c.records.slug === "string" && /^[a-z0-9-]{1,200}$/.test(c.records.slug) && isDay(c.records.read) ? { slug: c.records.slug, read: c.records.read, facts: (Array.isArray(c.records.facts) ? c.records.facts : []).slice(0, 20).map((f) => text(f, 1000)).filter(Boolean) } : null;
    return {
      id, kind: kind === "file" ? "note" : kind, title: text(c.title, LONGEST.title), text: text(c.text, LONGEST.text), also: (Array.isArray(c.also) ? c.also : []).slice(0, MOST.names).map((a) => text(a, LONGEST.title)).filter(Boolean),
      day: isDay(c.day) ? c.day : "", time: isTime(c.time) ? c.time : "", until: isDay(c.until) ? c.until : "", roughly: c.roughly === true, where: text(c.where, LONGEST.where), basis: oneOf<Basis>(c.basis, BASES, "guess"),
      source: text(c.source, LONGEST.source), link: safeLink(c.link), role: oneOf<Role>(c.role, ROLES, ""), sure: text(c.sure, LONGEST.sure), records, made: moment(c.made), changed: moment(c.changed),
    };
  });
  const here = (id: unknown): id is string => typeof id === "string" && (Object.hasOwn(cards, id) || files.has(id));
  const ties = entries<Tie>(raw.ties, MOST.ties, (t, id) =>
    here(t.from) && here(t.to) && t.from !== t.to
      ? { id, from: t.from, to: t.to, how: text(t.how, LONGEST.how) || "is joined to", basis: oneOf<Basis>(t.basis, BASES, "guess"), proof: (Array.isArray(t.proof) ? t.proof : []).filter(here).slice(0, 50), note: text(t.note, LONGEST.note), made: moment(t.made), changed: moment(t.changed) }
      : null,
  );
  const ideas = entries<Idea>(raw.ideas, MOST.ideas, (i, id) => ({ id, text: text(i.text, LONGEST.idea), ordinary: i.ordinary === true, marks: Object.fromEntries(Object.entries(isObject(i.marks) ? i.marks : {}).filter(([k, m]) => here(k) && (m === "for" || m === "against"))) as Record<string, Mark>, made: moment(i.made) }));
  const jobs = entries<Job>(raw.jobs, MOST.jobs, (j, id) => ({ id, text: text(j.text, LONGEST.job), state: oneOf<JobState>(j.state, JOB_STATES, "todo"), answer: text(j.answer, 1000), ...(Array.isArray(j.about) ? { about: j.about.filter(here).slice(0, 50) } : {}), made: moment(j.made) }));
  const spots = entries(raw.spots, MOST.cards * 2, (s, id) => (here(id) && Number.isFinite(s.x) && Number.isFinite(s.y) ? { x: Math.max(0, Math.min(20_000, Number(s.x))), y: Math.max(0, Math.min(20_000, Number(s.y))) } : null));
  const out = Object.fromEntries(Object.keys(ticks(raw.out, MOST.cards * 2)).filter(here).map((k) => [k, true as const]));
  const backedUp = isObject(raw.backedUp) && Number.isInteger(raw.backedUp.rev) ? { at: moment(raw.backedUp.at), rev: Number(raw.backedUp.rev) } : null;
  return { version: 1, id: raw.id, title: text(raw.title, LONGEST.title) || "My case", asking: text(raw.asking, LONGEST.asking), made: moment(raw.made), changed: moment(raw.changed), rev: Number.isInteger(raw.rev) ? Math.max(0, Number(raw.rev)) : 0, backedUp, cards, ties, ideas, jobs, passed: ticks(raw.passed, 5000), out, spots };
}

/** The same case under new ids, so a backup opens beside what is here and never over it. */
export function renamed(doc: CaseDoc, ids: ReadonlyMap<string, string>, caseId: string): CaseDoc {
  const to = (id: string) => ids.get(id) ?? id;
  const keys = <T,>(all: Record<string, T>, each: (v: T) => T = (v) => v) => Object.fromEntries(Object.entries(all).map(([k, v]) => [to(k), each(v)]));
  return {
    ...doc,
    id: caseId,
    cards: keys(doc.cards, (c) => ({ ...c, id: to(c.id) })),
    ties: Object.fromEntries(Object.entries(doc.ties).map(([k, t]) => [k, { ...t, from: to(t.from), to: to(t.to), proof: t.proof.map(to) }])),
    ideas: Object.fromEntries(Object.entries(doc.ideas).map(([k, i]) => [k, { ...i, marks: keys(i.marks) }])),
    jobs: Object.fromEntries(Object.entries(doc.jobs).map(([k, j]) => [k, j.about ? { ...j, about: j.about.map(to) } : j])),
    out: keys(doc.out),
    spots: keys(doc.spots),
    passed: Object.fromEntries(Object.keys(doc.passed).map((k) => [k.split("|").map(to).join("|"), true as const])),
  };
}
