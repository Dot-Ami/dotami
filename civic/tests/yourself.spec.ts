import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { FIRST, LETTERS, LETTER_SOURCES, LIMITS, LIMIT_SOURCES, OTHER_SITES, PARTS, PLATFORMS, SAFETY, SEARCH_YOURSELF, THEFT, pagesOpened } from "../lib/yourself/steps.ts";
import { unfilledPlaceholders } from "../lib/rules/approval.ts";

const read = (...p: string[]) => readFileSync(path.join(import.meta.dirname, "..", ...p), "utf8");
const page = read("app", "check-yourself", "page.tsx");
const steps = [...PARTS.flatMap((p) => p.steps), OTHER_SITES];
const links = [...steps.map((s) => s.url), ...PLATFORMS.flatMap((p) => [p.copy, p.close]), THEFT.url, ...[...LIMIT_SOURCES, ...LETTER_SOURCES, ...SAFETY.sources].map((c) => c.url)];

describe("checking yourself", () => {
  it("asks for nothing: no form or field, and its letters are never saved", () => {
    expect(page).not.toMatch(/<(?:form|input|textarea|select|button)\b|"use client"|local-store|fetch\(/);
    expect(page.match(/<LetterBox\b/g)).toHaveLength(1);
    expect(page).toMatch(/<LetterBox [^>]*\bunsaved\b/);
    const box = read("components", "letter-box.tsx");
    for (const line of box.split("\n").filter((l) => /\bsave\(key/.test(l))) expect(line).toMatch(/if \(!unsaved\) save/);
  });
  it("puts help for someone being watched before anything that could tip a person off", () => {
    expect(page.indexOf("SAFETY.title")).toBeGreaterThan(0);
    for (const later of ["THEFT.title", "PARTS.map", "LETTERS.map"]) expect(page.indexOf("SAFETY.title")).toBeLessThan(page.indexOf(later));
    expect(SAFETY.contacts[0].tel).toBe("911");
    expect(SAFETY.contacts[1].tel).toBe("211");
    expect(SAFETY.lines.join(" ")).toMatch(/before you change anything/);
  });
  it("links to nothing that looks up somebody else", () => {
    // Tools that answer about any face, username, email or phone number, and sites that sell reports on people.
    const LOOKUPS = /sherlock|maigret|whatsmyname|holehe|epieos|intelx|dehashed|leak-?check|facecheck|search4faces|spokeo|beenverified|whitepages|truepeople|truecaller|pipl|social-?searcher|namechk|lens\.google/i;
    for (const url of links) expect(url, url).not.toMatch(LOOKUPS);
    // Two sites whose front page searches for anyone: only their way out is linked.
    for (const url of links.filter((u) => /pimeyes|canada411|haveibeenpwned/.test(u))) expect(url).toMatch(/opt-out|OptOut|help\.html|NotifyMe/);
    // Every letter is about the person sending it.
    for (const l of LETTERS) expect(l.text, l.id).toMatch(/\b(?:my own personal information|my personal|information about me|I live in Alberta)\b/);
  });
  it("uses secure addresses, once each, and says how many we opened", () => {
    for (const url of links) expect(url).toMatch(/^https:\/\//);
    const listed = steps.map((s) => s.url);
    expect(new Set(listed).size).toBe(listed.length);
    // The short list repeats steps from the parts, so nothing on it skips the catch written there.
    for (const f of FIRST) expect(f.to.startsWith("#") || listed.includes(f.to), f.text).toBe(true);
    const { opened, all } = pagesOpened();
    expect(opened).toBe(steps.filter((s) => s.seen === "page").length);
    expect(all).toBe(steps.length + PLATFORMS.length * 2);
    // What this computer could open on the day: anything else marked as read would be untrue.
    for (const s of steps.filter((x) => x.seen === "page")) expect(new URL(s.url).host, s.title).toMatch(/^(?:www\.alberta\.ca|open\.alberta\.ca|www\.canada\.ca|www\.elections\.ab\.ca)$/);
  });
  it("tells someone caught in the theft what to do, not only what to avoid", () => {
    expect(`${THEFT.act.before}${THEFT.act.link}${THEFT.act.after}`).toMatch(/your bank.*both credit bureaus.*fraud alert.*Service Canada/);
    expect(PARTS.some((p) => `#${p.id}` === THEFT.act.to)).toBe(true);
    expect(THEFT.does).toMatch(/put online/);
  });
  it("sends someone a company ignored straight to the commissioner", () => {
    const step = steps.find((s) => s.title.startsWith("Refused or ignored? Alberta"))!;
    expect(step.does).toMatch(/never answers in its 45 days[^.]*, you can ask for a review then/);
  });
  it("says when a source is a catalogue page, not the act itself", () => {
    for (const c of [...LETTER_SOURCES, ...LIMIT_SOURCES].filter((x) => x.url.startsWith("https://open.alberta.ca/"))) expect(c.title).toMatch(/A2AJ law database.*catalogue page/);
  });
  it("promises no right to be deleted, and leaves blanks for the person to fill", () => {
    expect(LIMITS[0]).toMatch(/no general right to be deleted/);
    for (const l of LETTERS) {
      expect(unfilledPlaceholders(l.text).length, l.id).toBeGreaterThan(1);
      expect(l.text, l.id).not.toMatch(/must delete|right to (?:be deleted|deletion)|required by law to delete/i);
    }
    expect(LETTERS.find((l) => l.id === "access")!.before).toMatch(/social insurance number/);
    expect(SEARCH_YOURSELF.length).toBeGreaterThan(3);
  });
});
