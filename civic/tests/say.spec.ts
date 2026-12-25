import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { HOW_TO_REPORT, LOOKED_FOR, OFFICES, URGENT } from "../lib/say/report.ts";
import { CHECKED_ON, ROUTES, availability, needsRecheck } from "../lib/say/routes.ts";
import { STAGES } from "../lib/say/learn.ts";

const route = (id: string) => ROUTES.find((r) => r.id === id)!;

describe("ways to have a say", () => {
  it("opens and shuts on the right days", () => {
    expect(availability(route("budget-survey"), "2027-01-04").state).toBe("open");
    expect(availability(route("budget-survey"), "2027-01-05").state).toBe("ended");
    for (const id of ["initiative", "recall"]) {
      expect(availability(route(id), "2026-10-17").state, id).toBe("open");
      expect(availability(route(id), "2026-10-18").state, id).toBe("closed");
      expect(availability(route(id), "2028-10-17").state, id).toBe("closed");
      expect(availability(route(id), "2028-10-18").state, id).toBe("open");
    }
  });
  it("running for office shows the date of the next vote, not that it is open", () => {
    expect(availability(route("run-mla"), "2026-12-23").state).toBe("vote");
    expect(availability(route("run-mla"), "2027-10-19").state).toBe("ended");
    expect(availability(route("run-local"), "2029-10-15").state).toBe("vote");
  });
  it("says to check again once the rules were read more than 60 days ago", () => {
    expect(needsRecheck(CHECKED_ON)).toBe(false);
    expect(needsRecheck("2027-02-21")).toBe(false);
    expect(needsRecheck("2027-02-22")).toBe(true);
  });
  it("every route says who, how, cost, limits, and cites a page", () => {
    expect(new Set(ROUTES.map((r) => r.id)).size).toBe(ROUTES.length);
    for (const r of ROUTES) {
      for (const text of [r.can, r.who, r.costs, r.takes]) expect(text, r.id).toBeTruthy();
      expect(r.how.length && r.limits.length && r.links.length && r.citations.length, r.id).toBeTruthy();
      for (const l of r.links) expect(l.url, r.id).toMatch(/^https:\/\//);
    }
  });
  it("every stop on the money's journey has a source", () => {
    for (const s of STAGES) expect(s.citations.length, s.title).toBeGreaterThan(0);
  });
});

describe("reporting wrongdoing", () => {
  const page = readFileSync(path.join(import.meta.dirname, "..", "app", "report", "page.tsx"), "utf8");
  it("collects nothing: no form, field, script or storage on the page", () => {
    expect(page).not.toMatch(/<(?:form|input|textarea|select|button)\b|"use client"|local-store|fetch\(/);
  });
  it("puts danger and children first, and never invites anyone to look for material", () => {
    expect(page.indexOf("URGENT.map")).toBeLessThan(page.indexOf("OFFICES.map"));
    expect(URGENT[0].phone).toBe("911");
    expect(URGENT.map((u) => u.note ?? "").join(" ")).toMatch(/Never search for, save or share/);
  });
  it("tells people not to confront or post", () => {
    expect(HOW_TO_REPORT.join(" ")).toMatch(/Don't confront/);
    expect(HOW_TO_REPORT.join(" ")).toMatch(/Don't post it/);
  });
  it("says near the top that Crime Stoppers may not be taking tips, and doesn't promise more secrecy than there is", () => {
    expect(page.indexOf("CRIME_STOPPERS.text")).toBeLessThan(page.indexOf("HOW_TO_REPORT.map"));
    expect(URGENT.find((u) => /Trafficking/.test(u.name))!.note).toMatch(/has to report a child/);
    expect(OFFICES.find((o) => o.id === "tax")!.anonymous).toMatch(/can point to you/);
  });
  it("sends a sighting to the police, and prints no name or face", () => {
    expect(LOOKED_FOR.rules[0]).toMatch(/^Don't approach, follow, photograph or post/);
    expect(LOOKED_FOR.links.every((l) => l.url.startsWith("https://"))).toBe(true);
    expect(page).not.toMatch(/<img|<Image/);
  });
  it("says for every office whether you can stay anonymous, and cites it", () => {
    for (const o of OFFICES) {
      expect(o.anonymous, o.id).toBeTruthy();
      expect(o.citations.length, o.id).toBeGreaterThan(0);
    }
  });
});
