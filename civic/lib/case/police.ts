import { formatDate } from "../dates.ts";
import { fileLines } from "../evidence/checks.ts";
import type { EvidenceItem } from "../evidence/store.ts";
import { albertaDay } from "../evidence/sun.ts";
import { byWhen, whenLabel, type Live } from "./cards.ts";
import { phrases } from "./extract.ts";
import { BASES, JOB_STATES, KINDS, ROLES, isFirm, isSubject, type Card, type CaseDoc, type Tie } from "./model.ts";
import { tieWords, weighIdeas } from "./weigh.ts";

/**
 * The case as a file for police, or for anyone else with the power to look into it. It keeps apart
 * what the person saw, what a record shows, what they were told and what they only think, because an
 * officer has to. The screen and the saved page are made from the same blocks, so they can't differ.
 */
export type Block =
  | { t: "h"; level: 2 | 3; text: string }
  | { t: "p"; text: string; strong?: true }
  | { t: "list"; items: string[] }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "file"; n: number; id: string; name: string; path: string; type: string; lines: string[] };

export interface PoliceFile {
  title: string;
  blocks: Block[];
  /** The files that go with it, in the order they are numbered. */
  files: { item: EvidenceItem; n: number; path: string }[];
  leftOut: number;
  /** Names of people and bodies left out that are still in the words of this file, and under which headings. */
  stillNamed: { name: string; under: string[] }[];
}

export const FILE_RULES = [
  "Police decide what to do with this. It is one person’s account, not a finding that anyone did wrong.",
  "Each line says how it is known: seen, on record, told, or a guess.",
];

/** The day in Alberta, where an evening is already the next day by the clock moments are kept in. */
const dayOf = (moment: string) => formatDate(albertaDay(new Date(moment)));
const flat = (s: string) => s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
/** A name that stays inside its folder on any computer. It is cut first, so half an emoji left by the cut goes too. */
export const safeName = (name: string) => name.slice(-120).replace(/[\p{Cc}\p{Cf}\p{Cs}<>:"/\\|?*]+/gu, "_").replace(/^\.+/, "_") || "file";

const NAME = /^\p{Lu}[\p{L}\p{M}'’-]+(?: (?:\p{Lu}[\p{L}\p{M}.'’-]*))+$/u;
/** Whether some words name a card, by any name on it. For a person, the first or last name alone is enough: “Zephyrine says” gives Zephyrine Quillfeather away. */
function naming(c: Card): (words: string) => boolean {
  const whole = [c.title, ...c.also].map((n) => phrases(n).trim()).filter((n) => n.length >= 3);
  const parts = c.kind === "person" ? [c.title, ...c.also].filter((n) => NAME.test(n.trim())).flatMap((n) => n.split(/[^\p{L}\p{M}]+/u)).filter((w) => w.length >= 3) : [];
  return (words) => {
    const said = phrases(words);
    if (whole.some((n) => said.includes(` ${n} `))) return true;
    const each = new Set(words.split(/[^\p{L}\p{M}]+/u)); // Capitals kept, so “rose” isn't Rose.
    return parts.some((w) => each.has(w));
  };
}

export function policeFile(doc: CaseDoc, all: Live, items: EvidenceItem[], today: string): PoliceFile {
  const isOut = (id: string) => Object.hasOwn(doc.out, id);
  const cards = all.cards.filter((c) => !isOut(c.id));
  const ties = all.ties.filter((t) => !isOut(t.from) && !isOut(t.to)).map((t) => ({ ...t, proof: t.proof.filter((p) => !isOut(p)) }));
  const kept = items.filter((i) => !isOut(i.id) && all.by.has(i.id)).sort((a, b) => byWhen(all.by.get(a.id)!, all.by.get(b.id)!));
  const files = kept.map((item, i) => ({ item, n: i + 1, path: `files/${i + 1}/${safeName(item.name)}` }));
  const number = new Map(files.map((f) => [f.item.id, f.n]));

  // Someone left out mustn't come back in by a line the app itself writes, or in who told it.
  const gone = all.cards.filter((c) => isOut(c.id) && isSubject(c.kind)).map((c) => ({ c, in: naming(c) }));
  const namesGone = (words: string) => gone.some((g) => g.in(words));
  const HIDDEN = "someone or something left out of this file";

  // Every note and record gets a number too, so a line can point at what shows it.
  const papers = cards.filter((c) => c.kind === "note" || c.kind === "record").sort((a, b) => a.made.localeCompare(b.made) || a.id.localeCompare(b.id));
  papers.forEach((c, i) => number.set(c.id, i + 1));
  const isGuess = (id: string) => all.by.get(id)!.basis === "guess";
  const ref = (id: string) => `${all.by.get(id)!.kind === "file" ? "File" : "Note"} ${number.get(id)}${isGuess(id) ? (all.by.get(id)!.kind === "file" ? " (says AI made it)" : " (a guess)") : ""}`;
  const refs = (ids: string[]) => [...new Set(ids)].filter((id) => number.has(id)).map(ref).join(", ");
  // What shows a thing. A link that is only a guess shows nothing, and neither does a note that is one.
  const shownBy = (id: string) => refs(ties.filter((t) => t.basis !== "guess").flatMap((t) => (t.from === id ? [t.to, ...t.proof] : t.to === id ? [t.from, ...t.proof] : [])).filter((of) => !isGuess(of)));
  // A page of this site is no use on someone else's computer.
  const page = (c: Card) => (c.link.startsWith("http") ? c.link : "");
  const how = (c: Pick<Card, "basis" | "source">) => `${BASES[c.basis].short}${c.source ? `: ${namesGone(c.source) ? HIDDEN : flat(c.source)}` : ""}`;

  const blocks: Block[] = [];
  const h = (text: string, level: 2 | 3 = 2) => blocks.push({ t: "h", level, text });
  const p = (text: string, strong?: true) => blocks.push({ t: "p", text, ...(strong ? { strong } : {}) });

  p(`Made ${formatDate(today)}. ${FILE_RULES.join(" ")}`);
  p("Name: ______________________________   Phone: ______________________   Police file number: ____________________");
  if (doc.asking) {
    h("What this is about");
    p(doc.asking);
  }

  const events = cards.filter((c) => c.kind === "event" && c.basis !== "guess");
  if (events.length > 0) {
    h("What happened, in order");
    const row = (c: Card) => [whenLabel(c) || "No day given", [c.title, c.where && `At ${c.where}.`, c.text].filter(Boolean).join("\n"), how(c), shownBy(c.id)];
    blocks.push({ t: "table", head: ["When", "What", "How I know", "See"], rows: [...events.filter((c) => c.day).sort(byWhen), ...events.filter((c) => !c.day)].map(row) });
  }

  const people = cards.filter((c) => c.kind === "person" && c.basis !== "guess");
  if (people.length > 0) {
    h("People");
    blocks.push({ t: "table", head: ["Name or description", "Who they are to this", "How I know it’s them", "How I know they’re part of it", "See"], rows: people.map((c) => [[c.title, c.also.length > 0 && `Also: ${c.also.join(", ")}`, c.text].filter(Boolean).join("\n"), ROLES[c.role], c.sure || "Not written down", how(c), shownBy(c.id)]) });
  }

  const bodies = cards.filter((c) => (c.kind === "organisation" || c.kind === "place") && c.basis !== "guess");
  if (bodies.length > 0) {
    h("Organisations and places");
    for (const c of bodies) {
      h(c.title || "No title", 3);
      const lines = [c.also.length > 0 && `Also: ${c.also.join(", ")}`, c.kind === "place" && c.where, c.text, `How I know: ${how(c)}`, shownBy(c.id) && `See: ${shownBy(c.id)}`, page(c) && `Page: ${page(c)}`].filter((l): l is string => Boolean(l));
      blocks.push({ t: "list", items: [...lines, ...(c.records ? [`From public records, read ${formatDate(c.records.read)}. Being paid public money isn’t a sign of anything wrong.`, ...c.records.facts] : [])] });
    }
  }

  // A guessed event may not have happened, and a guessed person may be someone else, so nothing said of either stands. A firm or a place is there all the same: only its part in this is a guess.
  const shaky = (id: string) => all.by.get(id)!.basis === "guess" && all.by.get(id)!.kind !== "organisation" && all.by.get(id)!.kind !== "place";
  const sound = (t: Tie) => t.basis !== "guess" && !shaky(t.from) && !shaky(t.to);
  const line = (t: Tie) => `${tieWords(t, all.by)}. ${BASES[t.basis].short}${t.basis !== "guess" && !sound(t) ? ", but one end of it is a guess" : ""}.${t.note ? ` ${namesGone(t.note) ? `(A note here names ${HIDDEN}.)` : flat(t.note)}` : ""}${refs(t.proof) ? ` See ${refs(t.proof)}.` : ""}`;
  const firm = ties.filter((t) => sound(t) && isFirm(t.basis));
  const told = ties.filter((t) => sound(t) && t.basis === "told");
  if (firm.length > 0) {
    h("How they are joined");
    blocks.push({ t: "list", items: firm.map(line) });
  }
  if (told.length > 0) {
    h("Links I was told about");
    blocks.push({ t: "list", items: told.map(line) });
  }

  const notes = papers.filter((c) => c.basis !== "guess");
  if (notes.length > 0) {
    h("Notes and records");
    p("Each was written down on the day shown, by the clock of the computer it was written on.");
    blocks.push({
      t: "table",
      head: ["", "What it says", "How I know", "Written down"],
      rows: notes.map((c) => [`Note ${number.get(c.id)}`, [c.title, whenLabel(c), c.where && `At ${c.where}.`, c.text, page(c)].filter(Boolean).join("\n"), how(c), `${dayOf(c.made)}${dayOf(c.changed) !== dayOf(c.made) ? `, changed ${dayOf(c.changed)}` : ""}`]),
    });
  }

  const guessed = (c: Card) => {
    const said = [c.title, whenLabel(c), c.kind !== "file" && c.where && `At ${c.where}`, c.kind !== "file" && c.text].filter((s): s is string => Boolean(s)).map(flat).join(". ");
    if (c.kind === "file") return `File ${number.get(c.id)}: ${said}. The file says AI made it, or part of it.`;
    return `${c.kind === "note" || c.kind === "record" ? `Note ${number.get(c.id)}, ${c.kind === "note" ? "a note" : "a record"}` : KINDS[c.kind].name}: ${said}`;
  };
  const guesses = [...cards.filter((c) => c.basis === "guess").map(guessed), ...ties.filter((t) => t.basis === "guess" || !sound(t)).map(line)];
  if (guesses.length > 0) {
    h("What I think, but can’t show");
    p("These are guesses. Please don’t read them as facts.", true);
    blocks.push({ t: "list", items: guesses });
  }

  const weighed = weighIdeas(doc, { cards, by: new Map(cards.map((c) => [c.id, c])), ties });
  if (weighed.length > 0) {
    h("Explanations I considered");
    p("These are my own ideas, not findings. Beside each is what I thought went against it, and what I thought fitted.");
    const cite = (ids: string[]) => ids.map((id) => (number.has(id) ? ref(id) : `“${all.by.get(id)!.title || "No title"}”`)).join(", ") || "Nothing marked";
    blocks.push({ t: "table", head: ["Explanation", "Goes against it", "Fits it"], rows: weighed.map((w) => [`${w.idea.text}${w.idea.ordinary ? " (an ordinary reason)" : ""}`, cite(w.against), cite(w.for)]) });
  }

  const jobs = Object.values(doc.jobs).filter((j) => !j.about?.some(isOut)).sort((a, b) => a.made.localeCompare(b.made));
  if (jobs.length > 0) {
    h("What I checked, and what I don’t know");
    blocks.push({ t: "list", items: jobs.map((j) => `${j.text} ${JOB_STATES[j.state]}.${j.answer ? ` ${flat(j.answer)}` : ""}`) });
  }

  if (files.length > 0) {
    h("Photos and videos");
    p("The files are as they were given to me. The fingerprint (SHA-256) is worked out from the whole file, so it shows whether a file has changed since. A file’s own date and place can be wrong or edited.");
    for (const { item, n, path } of files) {
      const c = all.by.get(item.id)!;
      const { details: d } = item;
      blocks.push({
        t: "file", n, id: item.id, name: item.name, path, type: item.type,
        lines: [
          item.said.note && `What it shows, by my account: ${flat(item.said.note)}`,
          `When: ${whenLabel(c) ? `${whenLabel(c)}, by ${item.said.when ? "my account" : "the file’s own date"}` : "not known"}`,
          item.said.where && `Where, by my account: ${flat(item.said.where)}`,
          d.place && `Where, by the file: ${d.place.lat}, ${d.place.lon}`,
          d.camera && `Made with: ${flat(d.camera)}`,
          `How it came to me: ${namesGone(item.said.source) ? HIDDEN : flat(item.said.source) || "not written down"}`,
          item.from && `A still from ${flat(item.from.name)}, ${item.from.second.toFixed(1)} seconds in`,
          `Added ${dayOf(item.addedAt)}. Fingerprint: ${item.sha256}`,
          ...fileLines(item),
        ].filter((l): l is string => Boolean(l)),
      });
    }
  }

  const leftOut = all.cards.filter((c) => isOut(c.id)).length;
  h("About this file");
  blocks.push({
    t: "list",
    items: [
      `The case was started on ${dayOf(doc.made)} and last changed on ${dayOf(doc.changed)}, by this computer’s clock.`,
      leftOut === 0 ? "Nothing in the case was left out." : `${leftOut} ${leftOut === 1 ? "thing" : "things"} in the case ${leftOut === 1 ? "was" : "were"} left out of this file. I can explain why.`,
    ],
  });

  // The person's own sentences are never cut. They are told where a name is still in them.
  const under = new Map<string, Set<string>>();
  let heading = "The title";
  const look = (words: string) => {
    for (const g of gone) if (g.in(words)) under.set(g.c.title, (under.get(g.c.title) ?? new Set()).add(heading));
  };
  look(doc.title);
  for (const b of blocks) {
    if (b.t === "h" && b.level === 2) heading = b.text;
    if (b.t === "h" || b.t === "p") look(b.text);
    else if (b.t === "list") b.items.forEach(look);
    else if (b.t === "table") b.rows.flat().forEach(look);
    else [b.name, ...b.lines].forEach(look);
  }
  return { title: doc.title, blocks, files, leftOut, stillNamed: [...under].map(([name, at]) => ({ name, under: [...at] })) };
}

/** The fingerprints as sha256sum writes them, so any computer can check the whole folder at once. */
export const fingerprints = (file: PoliceFile) => file.files.map((f) => `${f.item.sha256}  ${f.path}`).join("\n") + "\n";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (s: string) => escape(s).replace(/\n/g, "<br>");
const SHOWN = /^image\/(?:jpeg|png|gif|webp|avif)$/;

/** The file as one page that opens anywhere, with no script in it and nothing fetched from anywhere else. */
export function policeHtml(file: PoliceFile): string {
  const body = file.blocks.map((b) => {
    if (b.t === "h") return `<h${b.level}>${escape(b.text)}</h${b.level}>`;
    if (b.t === "p") return b.strong ? `<p><strong>${lines(b.text)}</strong></p>` : `<p>${lines(b.text)}</p>`;
    if (b.t === "list") return `<ul>${b.items.map((i) => `<li>${lines(i)}</li>`).join("")}</ul>`;
    if (b.t === "table") return `<table><thead><tr>${b.head.map((c) => `<th>${escape(c)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${lines(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    const at = b.path.split("/").map(encodeURIComponent).join("/");
    return `<section class="file"><h3>File ${b.n}: ${escape(b.name)}</h3>${SHOWN.test(b.type) ? `<img src="${at}" alt="File ${b.n}">` : ""}<p><a href="${at}">${escape(b.path)}</a></p><ul>${b.lines.map((l) => `<li>${lines(l)}</li>`).join("")}</ul></section>`;
  });
  return `<!doctype html>
<html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>${escape(file.title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;color:#1f2328;background:#fff;max-width:52rem;margin:2rem auto;padding:0 1rem;overflow-wrap:anywhere}h1{font-size:1.6rem}h2{font-size:1.25rem;margin-top:2rem;border-bottom:1px solid #d8dee4}h3{font-size:1rem}table{border-collapse:collapse;width:100%}th{white-space:nowrap}th,td{border:1px solid #d8dee4;padding:.4rem;text-align:left;vertical-align:top}img{max-width:100%;max-height:24rem}.file{break-inside:avoid;margin-top:1.5rem}tr{break-inside:avoid}</style>
</head><body><h1>${escape(file.title)}</h1>
${body.join("\n")}
</body></html>
`;
}
