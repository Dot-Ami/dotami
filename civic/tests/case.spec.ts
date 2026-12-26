import { describe, expect, it } from "vitest";

import { live, whenTaken } from "@/lib/case/cards";
import { days, details, isPlainlyOrganisation, names } from "@/lib/case/extract";
import { findLinks, metresApart } from "@/lib/case/find";
import { BOX, layout } from "@/lib/case/layout";
import { changes, newCard, newCase, newTie, readCase, renamed, safeLink, sinceBackup, takeBack, weakest, wholeLink, withoutCard, type Card, type CaseDoc, type Kind, type Tie } from "@/lib/case/model";
import { fingerprints, policeFile, policeHtml, safeName } from "@/lib/case/police";
import { factsOf } from "@/lib/case/records";
import { gapLabel, story } from "@/lib/case/story";
import { hinges, ideaSummary, pathBetween, toCheck, weighIdeas } from "@/lib/case/weigh";
import { makeZip, readZip } from "@/lib/case/zip";
import type { EvidenceItem } from "@/lib/evidence/store";

/** Every person, firm and place in this file is invented. */
const NOW = "2026-12-26T12:00:00.000Z";
const card = (id: string, kind: Kind, given: Partial<Card> = {}) => newCard(id, kind, NOW, { title: id, basis: "saw", ...given });
const tie = (from: string, to: string, given: Partial<Tie> = {}) => newTie(`${from}-${to}`, from, to, given.how ?? "was at", given.basis ?? "saw", NOW, given);
const of = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((x) => [x.id, x]));
const made = (cards: Card[], ties: Tie[] = [], more: Partial<CaseDoc> = {}): CaseDoc => ({ ...newCase("case-1", "Pretend case", "Who took the pretend sign?", NOW), cards: of(cards), ties: of(ties), ...more });
const photo = (id: string, given: Partial<EvidenceItem> = {}): EvidenceItem => ({
  id, caseId: "board:case-1", name: `${id}.jpg`, type: "image/jpeg", size: 10, sha256: "a".repeat(64), addedAt: NOW, likeness: null, from: null,
  details: { readable: true, taken: null, offset: null, camera: null, software: null, place: null, saysAi: false, credentials: false }, said: { when: "", where: "", source: "", note: "" }, ...given,
});

describe("history", () => {
  it("shows what changed and takes it back exactly", () => {
    const before = made([card("a", "person"), card("b", "event")], [tie("a", "b")]);
    const after = withoutCard({ ...before, title: "Renamed" }, "a");
    const patches = changes(before, after);
    expect(patches.map((p) => `${p.part}:${p.id}`).sort()).toEqual(["about:title", "cards:a", "ties:a-b"]);
    expect(takeBack(after, patches)).toEqual(before);
  });
  it("won't take a change back over newer words", () => {
    const before = made([card("a", "note")]);
    const first = { ...before, cards: { a: { ...before.cards.a, text: "one" } } };
    const second = { ...before, cards: { a: { ...before.cards.a, text: "two" } } };
    expect(takeBack(second, changes(before, first))).toBeNull();
  });
  it("doesn't count moving a card on the map", () => {
    const before = made([card("a", "note")]);
    expect(changes(before, { ...before, spots: { a: { x: 5, y: 5 } } })).toEqual([]);
  });
  it("puts the map back as it was after tidying up", () => {
    const before = made([card("a", "note"), card("b", "note")], [], { spots: { a: { x: 5, y: 5 }, b: { x: 300, y: 5 } } });
    const tidy = { ...before, spots: {} };
    expect(takeBack(tidy, changes(before, tidy))).toEqual(before);
  });
  it("starts a card as a guess, and counts what a backup doesn't have yet", () => {
    expect(newCard("a", "person", NOW).basis).toBe("guess"); // Nobody said they saw it.
    const doc = made([], [], { rev: 7 });
    expect([sinceBackup(doc), sinceBackup({ ...doc, backedUp: { at: NOW, rev: 7 } }), sinceBackup({ ...doc, backedUp: { at: NOW, rev: 4 } })]).toEqual([7, 0, 3]);
  });
  it("takes a removed card out of proof, marks, spots and what was left out", () => {
    const doc = made([card("a", "person"), card("b", "person"), card("n", "note")], [tie("a", "b", { proof: ["n"] })], { ideas: { i: { id: "i", text: "x", ordinary: true, marks: { n: "for" }, made: NOW } }, out: { n: true }, spots: { n: { x: 1, y: 1 } } });
    const left = withoutCard(doc, "n");
    expect(left.ties["a-b"].proof).toEqual([]);
    expect(left.ideas.i.marks).toEqual({});
    expect([left.out, left.spots]).toEqual([{}, {}]);
  });
});

describe("reading a case from a file somebody else may have made", () => {
  it("round-trips a real one", () => {
    const doc = made([card("a", "person", { role: "witness", also: ["Zed"], day: "2026-03-01", time: "14:30" }), card("b", "event", { link: "https://example.com/x" })], [tie("a", "b", { proof: ["b"] })], { out: { a: true }, spots: { a: { x: 3, y: 4 } }, passed: { "named|a|b": true }, jobs: { j: { id: "j", text: "Ask", state: "asked", answer: "", made: NOW } }, ideas: { i: { id: "i", text: "x", ordinary: false, marks: { a: "against" }, made: NOW } }, backedUp: { at: NOW, rev: 0 } });
    expect(readCase(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });
  it("drops what doesn't belong and never lets a key reach the object's own machinery", () => {
    const raw = JSON.parse(`{"version":1,"id":"c","title":5,"cards":{"__proto__":{"kind":"person","title":"bad"},"ok":{"kind":"spy","basis":"certain","title":"${"x".repeat(500)}","link":"javascript:alert(1)","day":"2026-02-31","time":"25:00","extra":"no"},"f":{"kind":"file"}},"ties":{"t":{"from":"ok","to":"missing"},"u":{"from":"ok","to":"f","how":"","proof":["missing","ok"]},"s":{"from":"ok","to":"ok"}},"out":{"missing":true,"ok":true},"spots":{"ok":{"x":1e9,"y":"5"},"f":{"x":-5,"y":3}},"rev":-4}`);
    const doc = readCase(raw)!;
    expect(Object.keys(doc.cards)).toEqual(["ok", "f"]);
    expect(doc.cards.ok).toMatchObject({ kind: "note", basis: "guess", link: "", day: "", time: "" });
    expect(doc.cards.ok.title).toHaveLength(120);
    expect(doc.cards.ok).not.toHaveProperty("extra");
    expect(doc.cards.f.kind).toBe("note"); // a file's card comes from the file, never from the case
    expect(Object.keys(doc.ties)).toEqual(["u"]);
    expect(doc.ties.u).toMatchObject({ how: "is joined to", basis: "guess", proof: ["ok"] });
    expect(doc.out).toEqual({ ok: true });
    expect(doc.spots).toEqual({ f: { x: 0, y: 3 } });
    expect([doc.title, doc.rev]).toEqual(["My case", 0]);
    expect(({} as Record<string, unknown>).title).toBeUndefined();
    for (const bad of [null, [], "x", {}, { version: 2, id: "c" }, { version: 1, id: "../x" }]) expect(readCase(bad)).toBeNull();
  });
  it("only keeps web addresses and pages of this site", () => {
    expect(["https://example.com/a", "/org/pretend"].map(safeLink)).toEqual(["https://example.com/a", "/org/pretend"]);
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.example", "/\\evil.example", 'https://a"b', "file:///etc", 5]) expect(safeLink(bad)).toBe("");
  });
  it("makes a whole address of one typed the short way, and never keeps half of a long one", () => {
    expect([" www.pretend.example/a ", "https://pretend.example", "/org/pretend"].map(wholeLink)).toEqual(["https://www.pretend.example/a", "https://pretend.example", "/org/pretend"]);
    for (const bad of ["the newspaper", "javascript:alert(1)", "pretend", ""]) expect(wholeLink(bad), bad).toBe("");
    expect(safeLink(`https://pretend.example/${"a".repeat(3000)}`)).toBe("");
  });
  it("keeps which cards a line on the list is about", () => {
    const doc = made([card("a", "person")], [], { jobs: { j: { id: "j", text: "Ask", state: "todo", answer: "", about: ["a", "gone"], made: NOW } } });
    expect(readCase(JSON.parse(JSON.stringify(doc)))!.jobs.j.about).toEqual(["a"]);
    expect(renamed({ ...doc, jobs: { j: { ...doc.jobs.j, about: ["a"] } } }, new Map([["a", "A1"]]), "case-2").jobs.j.about).toEqual(["A1"]);
  });
  it("opens under new ids, with everything still pointing at the right card", () => {
    const doc = made([card("a", "person"), card("b", "event")], [tie("a", "b", { proof: ["b"] })], { out: { b: true }, spots: { a: { x: 1, y: 2 } }, passed: { "named|a|b": true }, ideas: { i: { id: "i", text: "x", ordinary: true, marks: { b: "for" }, made: NOW } } });
    const to = renamed(doc, new Map([["a", "A1"], ["b", "B1"]]), "case-2");
    expect([to.id, Object.keys(to.cards), to.cards.A1.id, to.out, to.passed, Object.keys(to.ideas.i.marks)]).toEqual(["case-2", ["A1", "B1"], "A1", { B1: true }, { "named|A1|B1": true }, ["B1"]]);
    expect(to.ties["a-b"]).toMatchObject({ from: "A1", to: "B1", proof: ["B1"] });
    expect(to.spots).toEqual({ A1: { x: 1, y: 2 } });
  });
});

describe("reading notes", () => {
  it("finds numbers, plates, addresses and exact sums, once each and by one key", () => {
    const found = details("Call 780-555-0134 or (780) 555 0134. The truck's plate was ABC-1234. Invoice INV-20417, $49,875 to billing@pretend.example. See https://www.pretend.example/a/. Room 204 cost $50,000 in 2024-25.");
    expect(found.map((d) => d.key).sort()).toEqual(["email:billing@pretend.example", "money:49875", "number:INV20417", "phone:7805550134", "plate:ABC1234", "web:pretend.example/a"]);
  });
  it("doesn't take a year, a day or a plain word and number for something telling", () => {
    expect(details("On 2026-03-01 the TAX 2024 form cost $1,000. Bay 1234 was shut. It was 1,500 metres, or 12/03/2026. $2.5 million, and $999.")).toEqual([]);
  });
  it("reads days with their times, and won't guess a year", () => {
    expect(days("On March 3, 2026 at 2:30 pm, then 4 Mar 2026, 2026-03-05 21:15, the 6th of March 2026 and March 9. Not 2026-02-31.")).toEqual([
      { day: "2026-03-03", time: "14:30", shown: "March 3, 2026" }, { day: "2026-03-04", time: "", shown: "4 Mar 2026" }, { day: "2026-03-05", time: "21:15", shown: "2026-03-05" }, { day: "2026-03-06", time: "", shown: "6th of March 2026" },
    ]);
    expect(days("May 1, 2026 at 12 am and May 2, 2026 at 12 p.m.").map((d) => d.time)).toEqual(["00:00", "12:00"]);
  });
  it("finds names, and doesn't take a sentence's first word with them", () => {
    expect(names("Yesterday Zephyrine Quillfeather met Tobias O'Wimple at Pretend Lake Hotel. Then Fabricated Software Ltd. paid the Society of Imaginary Arts. He left.")).toEqual([
      { name: "Zephyrine Quillfeather", kind: "person" }, { name: "Tobias O'Wimple", kind: "person" }, { name: "Pretend Lake Hotel", kind: "place" }, { name: "Fabricated Software Ltd.", kind: "organisation" }, { name: "Society of Imaginary Arts", kind: "organisation" },
    ]);
  });
  it("splits two names joined by “and”, keeps initials, and asks when a name could be either", () => {
    const read = (text: string) => names(text).map((n) => [n.name, n.kind]);
    expect(read("Later A. B. Nonesuch and Zephyrine Quillfeather went in.")).toEqual([["A. B. Nonesuch", "person"], ["Zephyrine Quillfeather", "person"]]);
    expect(read("We saw Jordan Bank there.")).toEqual([["Jordan Bank", ""]]);
    expect(read("The truck had ABC-1234 and INV-20417 on it.")).toEqual([]); // A plate or a file number is not a name.
  });
  it("doesn't call a truck's model, a road or a date a plate or a number", () => {
    expect(details("A RAM 1500 on HWY 216, near TWP 534, on 2026-MAR-03. My postal code is T0T 0T0.")).toEqual([]);
  });
  it("only calls a name an organisation's when the name says so", () => {
    expect(["Fabricated Software Ltd.", "Society of Imaginary Arts"].map(isPlainlyOrganisation)).toEqual([true, true]);
    expect(["Zephyrine Quillfeather", "Pretend Pumps"].map(isPlainlyOrganisation)).toEqual([false, false]);
  });
  it("stays quick on a long and awkward note", () => {
    const start = performance.now();
    for (const nasty of ["A".repeat(6000), "Aa ".repeat(2000), "1-".repeat(3000), "a@".repeat(3000), "$1,000,".repeat(850), "A-1/".repeat(1500), "www.".repeat(1500)]) [details(nasty), days(nasty), names(nasty)];
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe("possible links", () => {
  const quill = card("q", "person", { title: "Zephyrine Quillfeather", also: ["Zeph Q"] });
  const find = (cards: Card[], ties: Tie[] = [], items: EvidenceItem[] = [], passed = {}) => findLinks(live(made(cards, ties), items), items, passed);

  it("offers a name found in a note, whatever its accents, and stops once joined or refused", () => {
    const note = card("n", "note", { title: "Friday", text: "I saw Zéphyrine Quillfeather by the gate." });
    const [one] = find([quill, note]);
    expect(one).toMatchObject({ id: "named|q|n", how: "is named in", basis: "saw", but: expect.stringContaining("share a name") });
    expect(find([quill, note], [tie("n", "q")])).toEqual([]);
    expect(find([quill, note], [], [], { [one.id]: true })).toEqual([]);
  });
  it("is never surer than the words it came from", () => {
    const note = (basis: Card["basis"]) => card("n", "note", { text: "Zephyrine Quillfeather was there.", basis });
    expect((["told", "guess"] as const).map((b) => find([quill, note(b)])[0].basis)).toEqual(["told", "guess"]);
    expect(find([card("a", "note", { text: "780-555-0134", basis: "told" }), card("b", "record", { text: "780-555-0134", basis: "record" })])[0].basis).toBe("told");
  });
  it("doesn't make one name out of two sentences, and puts a name of one word last", () => {
    expect(find([card("b", "person", { title: "Barnaby Nonesuch" }), card("n", "note", { text: "So said Barnaby. Nonesuch Bakery was shut." })])).toEqual([]);
    expect(find([card("w", "person", { title: "Winnifred" }), card("n", "note", { text: "Winnifred was there." })])).toMatchObject([{ strength: 1, but: expect.stringContaining("a town, a street or someone else") }]);
  });
  it("doesn't match part of a word, a surname alone or a short nickname", () => {
    expect(find([card("s", "person", { title: "Ann" }), card("n", "note", { text: "Ann brought a banner. Annette too." })])).toEqual([]);
    expect(find([quill, card("n", "note", { text: "A Quillfeather was there." })])).toEqual([]);
  });
  it("offers two notes with the same phone number, written two ways", () => {
    const found = find([card("a", "note", { text: "780-555-0134 was on the card" }), card("b", "record", { text: "Tel (780) 555-0134" })]);
    expect(found).toMatchObject([{ rule: "detail", how: "has the same phone number as", strength: 3 }]);
  });
  it("keeps a no to one shared detail apart from another", () => {
    const pair = [card("a", "note", { text: "780-555-0134 and INV-20417" }), card("b", "record", { text: "INV-20417, 780-555-0134" })];
    const first = find(pair)[0];
    expect(find(pair, [], [], { [first.id]: true })).toHaveLength(1);
  });
  it("offers photos taken close together or that look alike, but not a still and its own video", () => {
    const place = (lat: number) => ({ ...photo("x").details, place: { lat, lon: -113.5 } });
    const [a, b, far] = [photo("p1", { details: place(53.5), likeness: "f0f0f0f0f0f0f0f0" }), photo("p2", { details: place(53.5005), likeness: "f0f0f0f0f0f0f0f0" }), photo("p3", { details: place(53.6) })];
    expect(find([], [], [a, b, far]).map((p) => p.rule).sort()).toEqual(["copy", "near"]);
    expect(find([], [], [a, { ...b, from: { name: "p1", sha256: a.sha256, second: 1 } }])).toEqual([]);
    expect(Math.round(metresApart({ lat: 53.5, lon: -113.5 }, { lat: 53.5005, lon: -113.5 }))).toBe(56);
  });
  it("offers two people who turn up together only when more than one source puts them there, and only as a guess", () => {
    const two = [card("q", "person"), card("t", "person")];
    const at = (source: string) => [card("e1", "event", { source: "Neighbour" }), card("e2", "event", { source })];
    const ties = [tie("q", "e1"), tie("q", "e2"), tie("t", "e1"), tie("t", "e2")];
    expect(find([...two, ...at("neighbour ")], ties).filter((p) => p.rule === "together")).toEqual([]);
    expect(find([...two, ...at("The shop's camera")], ties).filter((p) => p.rule === "together")).toMatchObject([{ basis: "guess", proof: ["e1", "e2"], but: expect.stringContaining("nothing about why") }]);
  });
  it("never offers a link from nothing, or to a card itself", () => {
    expect(find([])).toEqual([]);
    expect(find([card("n", "note", { text: "780-555-0134 780.555.0134" })])).toEqual([]);
  });
});

describe("weighing", () => {
  const chain = made(["a", "b", "c", "d", "e"].map((id) => card(id, id === "c" ? "event" : "person")), [tie("a", "b"), tie("b", "c", { basis: "guess" }), tie("c", "d", { basis: "told" }), tie("d", "e")]);
  it("takes the best shown way round, and is only as sure as its worst link", () => {
    const direct = made([card("a", "person"), card("b", "person"), card("c", "event")], [tie("a", "b", { basis: "guess" }), tie("a", "c"), tie("c", "b")]);
    const path = pathBetween(live(direct, []), "a", "b")!;
    expect([path.steps.map((s) => s.card.id), path.basis]).toEqual([["a", "c", "b"], "saw"]);
    expect(pathBetween(live(chain, []), "a", "e")!.basis).toBe("guess");
    expect(pathBetween(live(made([card("a", "note"), card("b", "note")]), []), "a", "b")).toBeNull();
    expect(weakest([])).toBe("saw");
  });
  it("finds the links two parts hang on, and none in a ring", () => {
    expect(hinges(live(chain, [])).map((h) => [h.tie.id, h.loose])).toEqual([["b-c", 2], ["c-d", 2]]);
    const ring = made(["a", "b", "c", "d"].map((id) => card(id, "person")), [tie("a", "b"), tie("b", "c"), tie("c", "d"), tie("d", "a")]);
    expect(hinges(live(ring, []))).toEqual([]);
    const twice = made(["a", "b", "c", "d"].map((id) => card(id, "person")), [tie("a", "b"), tie("b", "c"), { ...tie("c", "b"), id: "again" }, tie("c", "d")]);
    expect(hinges(live(twice, []))).toEqual([]); // two links between the same two parts: neither is the only one
  });
  it("puts a guess that everything hangs on first, and an impossible pair of places beside it", () => {
    const where = (id: string, place: string, time: string) => card(id, "event", { day: "2026-03-01", time, where: place });
    const doc = made([card("q", "person"), where("e1", "Pretend Mall", "14:00"), where("e2", "Nowhere Lake", "14:05"), where("e3", "Pretend Mall", "18:00")], [tie("q", "e1"), tie("q", "e2"), tie("q", "e3")]);
    const clashes = (d: CaseDoc) => toCheck(d, live(d, []), []).filter((c) => c.id.startsWith("clash"));
    expect(clashes(doc)).toMatchObject([{ text: expect.stringMatching(/^Your cards put “q” at “Pretend Mall” and “Nowhere Lake” within ten minutes: “e1” and “e2”/), about: ["q", "e1", "e2"] }]);
    // A guess, or having been told about a thing, puts nobody anywhere.
    expect(clashes({ ...doc, ties: { ...doc.ties, "q-e2": { ...doc.ties["q-e2"], basis: "guess" } } })).toEqual([]);
    expect(clashes({ ...doc, ties: { ...doc.ties, "q-e2": { ...doc.ties["q-e2"], how: "told me about" } } })).toEqual([]);
    expect(toCheck(chain, live(chain, []), [])[0]).toMatchObject({ id: "hinge|b-c", todo: expect.stringContaining("before any other") });
  });
  it("reminds about a person or an event left as a guess, and says which cards a line is about", () => {
    const doc = made([card("q", "person", { basis: "guess" }), card("e", "event", { basis: "guess", day: "2026-03-01" }), card("n", "note", { basis: "guess" })], [tie("q", "e")]);
    const checks = toCheck(doc, live(doc, []), []);
    expect(checks.filter((c) => c.id.startsWith("part|")).map((c) => [c.id, c.about]).sort()).toEqual([["part|e", ["e"]], ["part|q", ["q"]]]);
    expect(checks.every((c) => c.about.length > 0)).toBe(true);
  });
  it("asks how a person in a photo is known, who told, and where a file came from", () => {
    const items = [photo("p")];
    const doc = made([card("q", "person"), card("n", "note", { basis: "told" }), card("o", "organisation")], [tie("q", "p"), tie("q", "o", { basis: "record" })]);
    const ids = toCheck(doc, live(doc, items), items).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["sure|q", "who|n", "came|p", "day|p", "look|o", "proof|q-o"]));
    const known = made([card("q", "person", { sure: "I've met them" })], [tie("q", "p")]);
    expect(toCheck(known, live(known, items), items).map((c) => c.id)).not.toContain("sure|q");
  });
  it("counts two stories from one mouth once", () => {
    const told = (id: string, source: string) => card(id, "note", { basis: "told", source });
    const doc = (second: string) => made([card("q", "person"), told("n1", "A neighbour"), told("n2", second)], [tie("q", "n1"), tie("q", "n2")]);
    const has = (d: CaseDoc) => toCheck(d, live(d, []), []).some((c) => c.id === "one|q");
    expect([has(doc("a neighbour")), has(doc("A shopkeeper"))]).toEqual([true, false]);
  });
  it("orders explanations by what goes against them, ignores guesses, and never calls one true", () => {
    const doc = made([card("n", "note"), card("m", "note"), card("g", "note", { basis: "guess" })], [], {
      ideas: { a: { id: "a", text: "A thief took it", ordinary: false, marks: { n: "against", g: "against", m: "for" }, made: "1" }, b: { id: "b", text: "It blew away", ordinary: true, marks: { n: "for", g: "against" }, made: "2" } },
    });
    const weighed = weighIdeas(doc, live(doc, []));
    expect(weighed.map((w) => [w.idea.id, w.against, w.for])).toEqual([["b", [], ["n"]], ["a", ["n"], ["m"]]]);
    expect(ideaSummary(weighed, 3)).toContain("doesn’t make it true");
    const level = weighed.map((w) => ({ ...w, against: ["n"] }));
    expect(ideaSummary(level, 3)).toMatch(/^One thing goes against either .* or .*don|doesn’t tell them apart/);
    for (const n of [[], weighed.slice(0, 1), weighed.map((w) => ({ ...w, against: [], for: [] }))]) expect(ideaSummary(n, 0)).not.toMatch(/undefined|true/);
  });
});

describe("the map", () => {
  const ids = Array.from({ length: 60 }, (_, i) => `c${i}`);
  const ties = ids.slice(1).map((id, i) => ({ from: ids[Math.floor(i / 3)], to: id }));
  const clear = (spots: Map<string, { x: number; y: number }>) => {
    const all = [...spots.values()];
    return all.every((a, i) => all.slice(i + 1).every((b) => Math.abs(a.x - b.x) >= BOX.width - 1 || Math.abs(a.y - b.y) >= BOX.height - 1));
  };
  it("is the same every time, covers nothing, and starts in the corner", () => {
    const one = layout(ids, ties);
    expect(layout([...ids].reverse(), ties)).toEqual(one);
    expect(clear(one)).toBe(true);
    expect(Math.min(...[...one.values()].map((s) => s.x))).toBeGreaterThanOrEqual(0);
    expect([...one.values()].every((s) => Number.isFinite(s.x) && Number.isFinite(s.y))).toBe(true);
  });
  it("leaves every placed card where it was when one is added, and puts the new one near what it is joined to", () => {
    const fixed = Object.fromEntries(layout(ids, ties));
    const next = layout([...ids, "new"], [...ties, { from: "new", to: "c5" }], fixed);
    for (const id of ids) expect(next.get(id)).toEqual(fixed[id]);
    expect(clear(next)).toBe(true);
    expect(Math.hypot(next.get("new")!.x - fixed.c5.x, next.get("new")!.y - fixed.c5.y)).toBeLessThan(900);
    expect(Math.min(next.get("new")!.x, next.get("new")!.y)).toBeGreaterThanOrEqual(0);
  });
  it("puts joined cards nearer than cards that aren't", () => {
    const spots = layout(ids, ties);
    const apart = (a: string, b: string) => Math.hypot(spots.get(a)!.x - spots.get(b)!.x, (spots.get(a)!.y - spots.get(b)!.y) * 2);
    const mean = (list: number[]) => list.reduce((s, n) => s + n, 0) / list.length;
    expect(mean(ties.map((t) => apart(t.from, t.to)))).toBeLessThan(mean(ids.flatMap((a, i) => ids.slice(i + 1).map((b) => apart(a, b)))) * 0.6);
  });
  it("copes with none, one, and four hundred", () => {
    expect(layout([], []).size).toBe(0);
    expect(layout(["a"], [])).toEqual(new Map([["a", { x: 20, y: 20 }]]));
    const many = Array.from({ length: 400 }, (_, i) => `m${i}`);
    const start = performance.now();
    layout(many, []);
    expect(performance.now() - start).toBeLessThan(2500);
  });
});

describe("the storyboard", () => {
  it("puts dated things in order with the gaps between, and who was there under each", () => {
    const doc = made([card("late", "event", { day: "2026-03-20" }), card("e", "event", { day: "2026-03-01", time: "14:00" }), card("d", "event", { day: "2026-03-01" }), card("none", "event"), card("q", "person"), card("w", "place")], [tie("q", "e"), tie("late", "q", { basis: "guess" }), tie("w", "e")]);
    const told = story(live(doc, [photo("p", { said: { when: "2026-03-02T09:00", where: "", source: "", note: "" } })]));
    expect(told.frames.map((f) => [f.card.id, f.gap])).toEqual([["d", ""], ["e", ""], ["p", "1 day later"], ["late", "3 weeks later"]]);
    expect(told.rows.map((r) => [r.card.id, r.at.map((m) => m?.basis ?? "")])).toEqual([["q", ["", "saw", "", "guess"]], ["w", ["", "saw", "", ""]]]);
    expect(told.undated.map((c) => c.id)).toEqual(["none"]);
    expect(["2026-03-01", "2026-05-10", "2029-03-01"].map((d) => gapLabel("2026-03-01", d))).toEqual(["", "2 months later", "3 years later"]);
  });
  it("places somebody there only when a link says so, never because they were named or told someone", () => {
    const doc = made([card("e", "event", { day: "2026-03-01" }), card("n", "note", { day: "2026-03-02" }), card("told", "person"), card("was", "person"), card("both", "person"), card("own", "person")], [
      tie("told", "e", { how: "told me about" }), tie("told", "n", { how: "is named in" }), tie("was", "e", { how: "Was at " }), tie("was", "n", { how: "is shown in" }), tie("both", "e", { how: "told me about" }), tie("both", "e", { id: "second", how: "saw" }), tie("own", "e", { how: "was rumoured to be near" }),
    ]);
    expect(Object.fromEntries(story(live(doc, [])).rows.map((r) => [r.card.id, r.at.map((m) => m?.there ?? null)]))).toEqual({ told: [false, false], was: [true, false], both: [true, null], own: [false, null] });
  });
  it("is no surer that somebody was there than the panel, the link and their own card are", () => {
    const at = (panel: Card["basis"], link: Card["basis"], own: Card["basis"]) => story(live(made([card("e", "event", { day: "2026-03-01", basis: panel }), card("q", "person", { basis: own })], [tie("q", "e", { basis: link })]), [])).rows[0].at[0]!.basis;
    expect([at("saw", "saw", "saw"), at("saw", "told", "saw"), at("guess", "saw", "saw"), at("saw", "saw", "guess")]).toEqual(["saw", "told", "guess", "guess"]);
  });
  it("puts a file's own time on Alberta's clock, and lets the person's word come first", () => {
    const item = photo("p", { details: { ...photo("x").details, taken: "2026-07-02T02:00:00", offset: "+00:00" } });
    expect(whenTaken(item)).toEqual({ day: "2026-07-01", time: "20:00", from: "file" });
    expect(whenTaken({ ...item, said: { ...item.said, when: "2026-07-03T10:00" } })).toEqual({ day: "2026-07-03", time: "10:00", from: "said" });
  });
});

describe("the file for police", () => {
  const items = [photo("p1", { name: "../<img onerror=x>.jpg", said: { when: "2026-03-02T09:00", where: "The gate", source: "I took it", note: "A post" } }), photo("p2")];
  const doc = made(
    [card("q", "person", { title: "Zephyrine <script>alert(1)</script>", role: "witness", sure: "I know them" }), card("e", "event", { title: "Sign gone", day: "2026-03-01", text: "It was there\nand then not" }), card("g", "event", { title: "Someone sold it", basis: "guess" }), card("n", "note", { title: "What they said", basis: "told", source: "Tobias" }), card("s", "note", { title: "Kept back" })],
    [tie("q", "e", { proof: ["n"] }), tie("q", "g", { how: "sold", basis: "record" }), tie("q", "p1", { basis: "guess", how: "may be in" })],
    { out: { s: true, p2: true } },
  );
  const file = policeFile(doc, live(doc, items), items, "2026-12-26");
  const section = (title: string) => {
    const from = file.blocks.findIndex((b) => b.t === "h" && b.text === title);
    const to = file.blocks.findIndex((b, i) => i > from && b.t === "h" && b.level === 2);
    return JSON.stringify(file.blocks.slice(from, to === -1 ? undefined : to));
  };
  it("keeps what was seen, told and guessed apart", () => {
    expect(section("What happened, in order")).toContain("Sign gone");
    expect(section("What happened, in order")).not.toContain("sold");
    expect(section("What I think, but can’t show")).toMatch(/Someone sold it.*sold “Someone sold it”\. On record, but one end of it is a guess.*may be in/); // a link to a guess is a guess, whatever it says it rests on
    expect(section("Notes and records")).toContain("Told: Tobias");
  });
  it("leaves out what was held back, everywhere, and says that it did", () => {
    expect(JSON.stringify(file)).not.toContain("Kept back");
    expect(file.files.map((f) => f.item.id)).toEqual(["p1"]);
    expect(section("About this file")).toContain("2 things in the case were left out");
  });
  it("makes a page with no working code in it, and safe file names", () => {
    const html = policeHtml(file);
    expect(html).not.toMatch(/<script|<img onerror|javascript:/i);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("It was there<br>and then not");
    expect(html).toContain("default-src 'none'");
    expect(file.files[0].path).toMatch(/^files\/1\/[^/]*\.jpg$/);
    expect(fingerprints(file)).toBe(`${"a".repeat(64)}  ${file.files[0].path}\n`);
    expect([safeName("../../etc/passwd"), safeName(".."), safeName("a:b?.jpg"), safeName("")]).toEqual(["__.._etc_passwd", "_", "a_b_.jpg", "file"]);
  });
  it("cuts a name where an emoji stands without leaving half of it", () => {
    const cut = safeName(`${"🙂".repeat(60)}a.jpg`); // The cut falls inside one.
    expect([encodeURIComponent(cut).length > 0, cut.startsWith("_")]).toEqual([true, true]);
    expect(safeName("\ud83d.jpg")).toBe("_.jpg");
  });
  it("numbers what is under the explanations, and calls them ideas and not findings", () => {
    const with2 = { ...doc, ideas: { i: { id: "i", text: "The wind took it", ordinary: true, marks: { n: "against" as const }, made: NOW } } };
    const page = policeHtml(policeFile(with2, live(with2, items), items, "2026-12-26"));
    expect(page).toContain("These are my own ideas, not findings.");
    expect(page).toMatch(/The wind took it[\s\S]{0,80}Note 1/);
  });
  it("doesn't let a held-back name in through a source, a note on a link or the list, and warns about the person's own words", () => {
    const kept = made(
      [card("b", "person", { title: "Barnaby Nonesuch" }), card("w", "person"), card("n", "note", { title: "What was said", text: "Something fell.", basis: "told", source: "Barnaby Nonesuch, in March" }), card("own", "note", { title: "My note", text: "I asked Barnaby Nonesuch about it." })],
      [tie("w", "n", { how: "is named in", note: "Barnaby Nonesuch pointed them out" })],
      { out: { b: true }, jobs: { j: { id: "j", text: "Say how you know Barnaby Nonesuch", state: "todo", answer: "", about: ["b"], made: NOW } } },
    );
    const out = policeFile(kept, live(kept, []), [], "2026-12-26");
    expect(policeHtml(out).match(/Barnaby/g)).toHaveLength(1); // Only in the note the person wrote, which is never changed for them.
    expect(out.stillNamed).toEqual([{ name: "Barnaby Nonesuch", under: [expect.any(String)] }]);
    expect(policeHtml(out)).toContain("someone or something left out of this file");
  });
  it("never says anyone is guilty", () => {
    expect(policeHtml(file)).toContain("not a finding that anyone did wrong");
    expect(policeHtml(file)).not.toMatch(/\b(?:suspect|suspicious|guilty|culprit|red flag|criminal)\b/i);
  });
  it("works on an empty case", () => {
    const empty = newCase("c", "", "", NOW);
    expect(policeHtml(policeFile(empty, live(empty, []), [], "2026-12-26"))).toContain("Nothing in the case was left out.");
  });
});

describe("the zip", () => {
  const blob = (s: string | Uint8Array<ArrayBuffer>) => new Blob([s]);
  it("comes back byte for byte", async () => {
    const big = new Uint8Array(9_000_001).map((_, i) => (i * 31) & 255);
    const zip = await makeZip([{ name: "case.json", data: blob("{}") }, { name: "files/1/Déjà vu.jpg", data: blob(big) }, { name: "empty", data: blob("") }], new Date(NOW));
    const inside = (await readZip(zip))!;
    expect([...inside.keys()]).toEqual(["case.json", "files/1/Déjà vu.jpg", "empty"]);
    expect(Buffer.from(await (await inside.get("files/1/Déjà vu.jpg")!())!.arrayBuffer()).equals(Buffer.from(big))).toBe(true);
    expect((await inside.get("empty")!())!.size).toBe(0);
  });
  it("opens in an ordinary unzip program", async () => {
    const { execFileSync } = await import("node:child_process");
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const at = `${mkdtempSync(`${(await import("node:os")).tmpdir()}/civic-zip-`)}/a.zip`;
    writeFileSync(at, Buffer.from(await (await makeZip([{ name: "a/b.txt", data: blob("hello") }], new Date(NOW))).arrayBuffer()));
    expect(execFileSync("python3", ["-I", "-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),z.read('a/b.txt').decode())", at]).toString().trim()).toBe("None hello");
  });
  it("won't hand over a damaged file, and refuses one cut short or made up", async () => {
    const bytes = new Uint8Array(await (await makeZip([{ name: "a", data: blob("hello there") }], new Date(NOW))).arrayBuffer());
    const bent = bytes.slice();
    bent[33] ^= 1;
    expect(await (await readZip(blob(bent)))!.get("a")!()).toBeNull();
    expect(await readZip(blob(bytes.slice(0, -5)))).toBeNull();
    expect(await readZip(blob("not a zip at all, only some words"))).toBeNull();
    const wild = bytes.slice();
    new DataView(wild.buffer).setUint32(wild.length - 22 - 47 + 42, 4_000_000_000, true); // the first file is said to start past the end
    expect(await (await readZip(blob(wild)))!.get("a")!()).toBeNull();
  });
});

it("cuts an organisation's records down to lines that carry their own caution", () => {
  const org = { name: "Pretend", slug: "pretend", grants_cents: 100, sole_cents: 200, paid_cents: 300, federal_cents: 0, sole_count: 1, first_year: 2020, last_year: 2024, leads: [{ id: "x", question: "Why?" }], corporations: [{ name: "Pretend Inc.", number: "0000001", since: "2020-01-01", says: "open", byName: true, kind: "" }], charities: [] };
  expect(factsOf(org, (c) => `$${c / 100}`)).toEqual(["Alberta grants: $1.", "Paid by Alberta departments as a supplier: $3.", "Alberta contracts without competition: 1, worth $2. This overlaps with what departments paid it.", "Federal register: Pretend Inc., number 0000001, dated 2020-01-01. Today: open. Matched by name, which isn’t proof.", "A question for the department that paid it, not a finding: Why?"]);
});
