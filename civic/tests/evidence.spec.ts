import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { clockLabel, evidenceLines, fileLines, whatItSays } from "@/lib/evidence/checks";
import { cameraOffset, cameraTime, readDetails, realPlace, sha256, type FileDetails } from "@/lib/evidence/details";
import { SAMPLE, likeness, samePicture } from "@/lib/evidence/likeness";
import { compass, momentOf, offsetLabel, readPlace, sunAt, sunSentence } from "@/lib/evidence/sun";
import { toMarkdown } from "@/lib/money/case";
import type { Step } from "@/lib/money/next-steps";
import { middleware } from "@/middleware";

/** Every file here is drawn by a script: an invented scene, an invented camera, and the public grounds of the legislature as the place. */
const fixture = (name: string, type: string) => new Blob([readFileSync(path.join(import.meta.dirname, "fixtures", "evidence", name))], { type });
const PLAIN: FileDetails = { readable: true, taken: null, offset: null, camera: null, software: null, place: null, saysAi: false, credentials: false };
const NOTHING = { when: "", where: "" };
const ADDED = "2026-12-24T12:00:00.000Z";

const bytes = (value: number, size: number) => Buffer.from(value.toString(16).padStart(size * 2, "0"), "hex");
/** One box of an MP4: its length, its type, what's in it. */
const box = (type: string, ...inside: (Buffer | string)[]) => {
  const body = Buffer.concat(inside.map((i) => (typeof i === "string" ? Buffer.from(i, "latin1") : i)));
  return Buffer.concat([bytes(body.length + 8, 4), Buffer.from(type, "latin1"), body]);
};
const mp4 = (...parts: Buffer[]) => new Blob([Buffer.concat([box("ftyp", "isom"), ...parts])], { type: "video/mp4" });
/** The index's date box, for a moment in UTC. */
const dated = (iso: string) => box("mvhd", bytes(0, 4), bytes(Date.parse(iso) / 1000 + 2_082_844_800, 4), Buffer.alloc(92));

/** The smallest picture that carries words: a TIFF with one list of tags, and the camera's own list if given. */
function tiff(tags: Record<number, string>, camera: Record<number, string> = {}): Blob {
  const list = (all: [number, string | number][], at: number) => {
    let after = at + 2 + all.length * 12 + 4;
    const words: Buffer[] = [];
    const rows = all.sort((a, b) => a[0] - b[0]).map(([tag, value]) => {
      if (typeof value === "number") return Buffer.concat([bytes(tag, 2), bytes(4, 2), bytes(1, 4), bytes(value, 4)]);
      const text = Buffer.from(`${value}\0`.padEnd(6, "\0"), "latin1");
      words.push(text);
      after += text.length;
      return Buffer.concat([bytes(tag, 2), bytes(2, 2), bytes(text.length, 4), bytes(after - text.length, 4)]);
    });
    return Buffer.concat([bytes(all.length, 2), ...rows, bytes(0, 4), ...words]);
  };
  const own = list(Object.entries(camera).map(([t, v]) => [Number(t), v]), 8);
  const main = list([...Object.entries(tags).map(([t, v]): [number, string] => [Number(t), v]), [0x8769, 8]], 8 + own.length);
  return new Blob([Buffer.from("MM\0*"), bytes(8 + own.length, 4), own, main], { type: "image/tiff" });
}

describe("what a file says about itself", () => {
  it("reads a photo's date on the camera's own clock, its offset, camera and place", async () => {
    expect(await readDetails(fixture("with-details.jpg", "image/jpeg"))).toEqual({ ...PLAIN, taken: "2026-07-01T14:00:00", offset: "-06:00", camera: "Pretend Camera One", software: "Pretend OS 1.0", place: { lat: 53.5338, lon: -113.5065 } });
  });
  it("reads the same from a video, without needing the whole of it", async () => {
    expect(await readDetails(fixture("with-details.mp4", "video/mp4"))).toEqual({ ...PLAIN, taken: "2026-07-01T20:00:00", offset: "+00:00", place: { lat: 53.5338, lon: -113.5065 } });
  });
  it("reads the kinds of file an iPhone saves, whose photo index puts the details at a base address", async () => {
    const photo = await readDetails(fixture("with-details.heic", "image/heic"));
    expect(photo).toEqual(await readDetails(fixture("with-details.jpg", "image/jpeg")));
    expect(await readDetails(fixture("with-details.mov", "video/quicktime"))).toEqual({ ...PLAIN, camera: "Pretend Phone Two", taken: "2026-07-01T14:00:00", offset: "-06:00", place: { lat: 53.5338, lon: -113.5065 } });
  });
  it("details that are there but damaged are never reported as missing", async () => {
    const bytes = readFileSync(path.join(import.meta.dirname, "fixtures", "evidence", "with-details.heic"));
    bytes.fill(255, bytes.lastIndexOf("Exif") + 6, bytes.lastIndexOf("Exif") + 30);
    const damaged = await readDetails(new Blob([bytes], { type: "image/heic" }));
    expect(damaged.readable).toBe(false);
    expect(whatItSays(damaged, NOTHING, ADDED).join(" ")).not.toContain("carries no date");
  });
  it("doesn't take an editor's time zone for the camera's", async () => {
    const [make, changed, shot, offset, shotOffset] = [0x010f, 0x0132, 0x9003, 0x9010, 0x9011];
    const at = "2026:07:01 14:00:00";
    expect(await readDetails(tiff({ [make]: "X", [changed]: "2026:07:09 09:00:00" }, { [shot]: at, [offset]: "+02:00" }))).toMatchObject({ taken: "2026-07-01T14:00:00", offset: null });
    expect((await readDetails(tiff({ [make]: "X", [changed]: at }, { [shot]: at, [offset]: "-06:00" }))).offset).toBe("-06:00");
    expect((await readDetails(tiff({ [make]: "X" }, { [shot]: at, [offset]: "+02:00", [shotOffset]: "-06:00" }))).offset).toBe("-06:00");
  });
  it("reads the second place programs write a photo's details, and prefers the camera's own", async () => {
    const xmp = `http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" exif:GPSLatitude="53,32.028N" exif:GPSLongitude="113,30.39W" exif:DateTimeOriginal="2026-07-01T14:00:00-06:00" xmp:CreatorTool="Adobe Photoshop 25.0"/></rdf:RDF></x:xmpmeta>`;
    const part = Buffer.concat([Buffer.from([0xff, 0xe1]), bytes(xmp.length + 2, 2), Buffer.from(xmp, "latin1")]);
    const only = new Blob([Buffer.concat([Buffer.from([0xff, 0xd8]), part, Buffer.from([0xff, 0xd9])])], { type: "image/jpeg" });
    expect(await readDetails(only)).toEqual({ ...PLAIN, taken: "2026-07-01T14:00:00", offset: "-06:00", software: "Adobe Photoshop 25.0", place: { lat: 53.5338, lon: -113.5065 } });
    const whole = readFileSync(path.join(import.meta.dirname, "fixtures", "evidence", "with-details.jpg"));
    const both = new Blob([whole.subarray(0, 2), Buffer.from(part.toString("latin1").replace("53,32.028N", "10,00.000N").replace("2026-07-01", "2020-01-01"), "latin1"), whole.subarray(2)], { type: "image/jpeg" });
    expect(await readDetails(both)).toEqual(await readDetails(fixture("with-details.jpg", "image/jpeg")));
  });
  it("finds the signature of an AI tool in a video, wherever the box sits", async () => {
    const signed = box("uuid", Buffer.alloc(16, 1), "jumb c2pa trainedAlgorithmicMedia");
    for (const film of [mp4(signed, box("moov", dated("2026-07-01T20:00:00Z"))), mp4(box("moov", dated("2026-07-01T20:00:00Z")), box("mdat", "x"), signed), mp4(signed)]) expect(await readDetails(film)).toMatchObject({ saysAi: true, credentials: true });
    expect(await readDetails(mp4(box("moov", dated("2026-07-01T20:00:00Z")), box("mdat", "trainedAlgorithmicMedia")))).toMatchObject({ saysAi: false, credentials: false });
  });
  it("reads a video's camera, program and place in the other ways they are written", async () => {
    const place = box("loci", bytes(0, 6), "home\0", bytes(0, 1), bytes(2 ** 32 - Math.round(113.5065 * 65_536), 4), bytes(Math.round(53.5338 * 65_536), 4), bytes(0, 4), "earth\0\0");
    const user = box("udta", box("©mak", bytes(7, 2), bytes(0, 2), "Pretend"), box("©mod", bytes(9, 2), bytes(0, 2), "Phone Two"), box("©swr", bytes(6, 2), bytes(0, 2), "CapCut"), place);
    expect(await readDetails(mp4(box("moov", user)))).toEqual({ ...PLAIN, camera: "Pretend Phone Two", software: "CapCut", place: { lat: 53.5338, lon: -113.5065 } });
  });
  it("reads an index that gives its length the long way", async () => {
    const inside = dated("2026-07-01T20:00:00Z");
    const long = Buffer.concat([bytes(1, 4), Buffer.from("moov"), bytes(inside.length + 16, 8), inside]);
    expect((await readDetails(mp4(long))).taken).toBe("2026-07-01T20:00:00");
  });
  // Each of these ran for many seconds, or crashed the tab, before the reader set itself limits. The runner stops a test at five.
  it("a photo whose tags all point at the same million numbers is read at once", async () => {
    const tags = 1600;
    const row = (i: number) => Buffer.concat([bytes(0x9100 + i, 2), bytes(3, 2), bytes(1_000_000, 4), bytes(8 + 2 + tags * 12 + 4, 4)]);
    const heavy = Buffer.concat([Buffer.from("MM\0*"), bytes(8, 4), bytes(tags, 2), ...Array.from({ length: tags }, (_, i) => row(i)), bytes(0, 4), Buffer.alloc(2_000_000, 1)]);
    expect((await readDetails(new Blob([heavy], { type: "image/tiff" }))).taken).toBeNull();
  });
  it("a video made of a million tiny pieces is given up on", async () => {
    const film = new Blob([Buffer.alloc(24_000_000, box("free")), box("moov", dated("2026-07-01T20:00:00Z"))], { type: "video/mp4" });
    expect((await readDetails(film)).readable).toBe(false);
  });
  it("a copy with nothing left says nothing, and a file it can't read says that instead", async () => {
    expect(await readDetails(fixture("smaller-copy.jpg", "image/jpeg"))).toEqual(PLAIN);
    expect((await readDetails(new Blob(["not a picture"], { type: "image/webp" }))).readable).toBe(false);
    expect((await readDetails(new Blob([new Uint8Array(40)], { type: "video/mp4" }))).readable).toBe(false);
    expect((await readDetails(new Blob([new Uint8Array(3)], { type: "video/webm" }))).readable).toBe(false);
  });
  it("a video cut off part-way doesn't hang or throw", async () => {
    const whole = readFileSync(path.join(import.meta.dirname, "fixtures", "evidence", "with-details.mp4"));
    for (const at of [9, 20, 400, whole.length - 5]) expect(await readDetails(new Blob([whole.subarray(0, at)], { type: "video/mp4" }))).toHaveProperty("readable");
  });
  it("finds a file that says AI made it", async () => {
    const marked = new Blob([readFileSync(path.join(import.meta.dirname, "fixtures", "evidence", "smaller-copy.jpg")), "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"], { type: "image/jpeg" });
    expect((await readDetails(marked)).saysAi).toBe(true);
  });
  it("drops the zeros a camera writes when it doesn't know", () => {
    expect(cameraTime("0000:00:00 00:00:00")).toBeNull();
    expect(cameraTime("    :  :     :  :  ")).toBeNull();
    expect(cameraOffset("-0600")).toBe("-06:00");
    expect(cameraOffset("Z")).toBe("+00:00");
    expect(cameraOffset("Mountain")).toBeNull();
    expect(realPlace(0, 0)).toBeNull();
    expect(realPlace(NaN, 3)).toBeNull();
    expect(realPlace(95, 3)).toBeNull();
  });
  it("gives the fingerprint any other SHA-256 tool gives, and a different one for a different byte", async () => {
    expect(await sha256(new Blob(["abc"]))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await sha256(new Blob(["abd"]))).not.toBe(await sha256(new Blob(["abc"])));
  });
});

describe("the sun", () => {
  // Worked out separately with PyEphem 4 (no refraction), north and south, day and night.
  it.each([
    ["2026-07-01T20:00:00Z", 53.5338, -113.5065, 59.24, 189.94],
    ["2026-12-21T19:30:00Z", 53.5338, -113.5065, 13.02, 179.47],
    ["2026-03-20T14:00:00Z", 51.05, -114.07, 2.55, 93.18],
    ["2026-06-21T06:00:00Z", 58.5, -117.1, -4.93, 334.8],
    ["2026-09-01T02:30:00Z", 49.7, -112.8, -2.97, 286.56],
    ["2026-01-15T03:00:00Z", -33.87, 151.21, 72.32, 312.49],
  ])("%s at %f, %f", (when, lat, lon, height, direction) => {
    const sun = sunAt(new Date(when), lat, lon);
    expect(Math.abs(sun.height - height)).toBeLessThan(0.05);
    expect(Math.abs(sun.direction - direction)).toBeLessThan(0.05);
  });
  it("reads a clock with no offset as Alberta's, summer and winter, and a camera's own offset as written", () => {
    expect(momentOf("2024-07-01T14:00", null)).toEqual({ when: new Date("2024-07-01T20:00:00Z"), minutes: -360 });
    expect(momentOf("2024-01-01T14:00", null)).toEqual({ when: new Date("2024-01-01T21:00:00Z"), minutes: -420 });
    expect(momentOf("2024-07-01T14:00:00", "+05:30")).toEqual({ when: new Date("2024-07-01T08:30:00Z"), minutes: 330 });
    expect(momentOf("2024-02-31T14:00", null)).toBeNull();
    expect(momentOf("", null)).toBeNull();
    expect(offsetLabel(-360)).toBe("UTC−6");
    expect(offsetLabel(330)).toBe("UTC+5:30");
  });
  it("reads a place the way maps copy it, and nothing else", () => {
    expect(readPlace("53.5338, -113.5065")).toEqual({ lat: 53.5338, lon: -113.5065 });
    expect(readPlace("(53.5338, −113.5065)")).toEqual({ lat: 53.5338, lon: -113.5065 });
    expect(readPlace("Edmonton")).toBeNull();
    expect(readPlace("253, 10")).toBeNull();
    expect(readPlace("53.5")).toBeNull();
  });
  it("says what to look for", () => {
    expect(sunSentence(sunAt(new Date("2026-12-21T19:30:00Z"), 53.5338, -113.5065))).toBe("The sun was 13° up, in the south. Shadows would point north, and a 2-metre post would throw one about 8.6 metres long on flat ground.");
    expect(sunSentence({ height: -20, direction: 0 })).toMatch(/dark/);
    expect(sunSentence({ height: -3, direction: 280 })).toMatch(/no sharp shadows/);
    expect(sunSentence({ height: 1, direction: 90 })).toMatch(/horizon, in the east.*point west/);
    expect(compass(359)).toBe("north");
    expect(sunSentence({ height: -0.5, direction: 300 })).toMatch(/right on the horizon/); // Still in sight.
    expect([-20, -3, -0.5, 1, 40].map((height) => sunSentence({ height, direction: 200 })).join(" ")).not.toMatch(/wasn't taken|fake|proves/);
  });
});

describe("copies of one picture", () => {
  const draw = (light: (x: number, y: number) => number) => {
    const rgba = new Uint8ClampedArray(SAMPLE.width * SAMPLE.height * 4);
    for (let y = 0; y < SAMPLE.height; y++) for (let x = 0; x < SAMPLE.width; x++) rgba.fill(light(x, y), (y * SAMPLE.width + x) * 4, (y * SAMPLE.width + x) * 4 + 3);
    return rgba;
  };
  const scene = (x: number, y: number) => 128 + 100 * Math.sin(x / 9 + (y * y) / 300);
  it("a darker, slightly noisy copy still matches, and another scene doesn't", () => {
    const one = likeness(draw(scene));
    expect(one).toMatch(/^[0-9a-f]{16}$/);
    expect(samePicture(one, likeness(draw((x, y) => scene(x, y) * 0.8 + ((x * 7 + y * 3) % 5))))).toBe(true);
    expect(samePicture(one, likeness(draw((x, y) => 128 + 100 * Math.cos(x / 5 - y / 11))))).toBe(false);
  });
  it("letters, night shots and open fields aren't called copies of one another", () => {
    const line = (y: number, x: number, ends: number[]) => (y % 8 < 3 && x < ends[Math.floor(y / 8)] ? 60 : 250);
    const lamp = (at: number) => (x: number, y: number) => (Math.abs(x - at) < 5 && Math.abs(y - 30) < 5 ? 240 : 8);
    const field = (sky: number, ground: number, barn: number) => (x: number, y: number) => (y > 25 && y < 40 && Math.abs(x - barn) < 6 ? 90 : y < 34 ? sky : ground);
    const plain = [
      draw((x, y) => line(y, x, [30, 60, 62, 58, 20, 61, 59, 40])),
      draw((x, y) => line(y, x, [50, 58, 61, 60, 62, 33, 10, 45])),
      draw(lamp(20)),
      draw(lamp(50)),
      draw(field(210, 120, 30)),
      draw(field(60, 30, 52)),
    ].map(likeness);
    for (const a of plain) for (const b of plain) if (a !== b) expect(samePicture(a, b)).toBe(false);
  });
  it("a blank frame matches nothing, not even another blank frame", () => {
    const blank = likeness(draw((x) => 100 + (x % 3)));
    expect(blank).toBeNull();
    expect(samePicture(blank, blank)).toBe(false);
  });
});

const STEPS = [{ id: "row", title: "Check the row" }] as unknown as Step[];

describe("what the screen says about a file", () => {
  it("no details is called ordinary, never suspicious", () => {
    expect(whatItSays(PLAIN, NOTHING, ADDED).join(" ")).toMatch(/this is ordinary/);
    expect(whatItSays({ ...PLAIN, readable: false }, NOTHING, ADDED).join(" ")).toMatch(/says nothing about whether it's real/);
  });
  it("says when the date told and the date in the file differ, with the ordinary reason first", () => {
    const d = { ...PLAIN, taken: "2026-07-01T14:00:00", offset: "-06:00" };
    expect(whatItSays(d, { when: "2026-08-15T10:00", where: "" }, ADDED).join(" ")).toMatch(/You put 2026-08-15, but the file says 2026-07-01\. A wrong clock/);
    expect(whatItSays(d, { when: "2026-07-01T15:00", where: "" }, ADDED)).toEqual([]);
  });
  it("points out an editor, an AI tool and a clock in the future", () => {
    expect(whatItSays({ ...PLAIN, camera: "X", software: "Adobe Photoshop 25.0" }, NOTHING, ADDED).join(" ")).toMatch(/editing program/);
    expect(whatItSays({ ...PLAIN, camera: "X", software: "Midjourney" }, NOTHING, ADDED).join(" ")).toMatch(/make pictures up/);
    expect(whatItSays({ ...PLAIN, taken: "2031-01-01T00:00:00" }, NOTHING, ADDED).join(" ")).toMatch(/clock was wrong/);
    expect(whatItSays({ ...PLAIN, camera: "X", software: "Pretend OS 1.0" }, NOTHING, ADDED)).toEqual([]);
  });
  it("never calls a file fake or real, or a person anything", () => {
    const all = [true, false].flatMap((readable) => [true, false].flatMap((saysAi) => whatItSays({ ...PLAIN, readable, saysAi, credentials: true, taken: "2031-01-01T00:00:00", software: "GIMP" }, { when: "2020-01-01T00:00", where: "" }, ADDED))).join(" ");
    expect(all).not.toMatch(/\b(?:fake|forged|proves?|guilty|suspect|genuine|authentic)\b/i);
  });
  it("travels with the saved case file: fingerprint, what the file says, and what was told, kept apart", () => {
    const lines = evidenceLines({ name: "gate.jpg", size: 4189, sha256: "ab".repeat(32), addedAt: ADDED, details: { ...PLAIN, taken: "2026-07-01T14:00:00", offset: "-06:00" }, from: null, said: { when: "2026-07-01T15:00", where: "The north gate", source: "I took it", note: "A truck at the gate" } });
    const text = toMarkdown({ question: "Q?", rows: ["r"], ordinary: ["o"], steps: STEPS, notes: {}, evidence: lines, on: "2026-12-24" });
    expect(text).toContain("## Photos and videos");
    expect(text).toContain(`Fingerprint (SHA-256): ${"ab".repeat(32)}`);
    expect(text).toContain("The file says it was made 2026-07-01 at 14:00 UTC−6");
    expect(text).toContain("Said to have been taken 2026-07-01 at 15:00");
    expect(text).not.toMatch(/I was told/);
    expect(toMarkdown({ question: "Q?", rows: [], ordinary: [], steps: STEPS, notes: {}, on: "x" })).not.toContain("Photos and videos");
  });
  it("a video's UTC time comes with Alberta's, across a clock change", () => {
    expect(clockLabel("2024-07-01T20:00:00", "+00:00")).toBe("2024-07-01 at 14:00 in Alberta (2024-07-01 at 20:00 UTC)");
    expect(clockLabel("2024-01-01T20:00:00", "+00:00")).toBe("2024-01-01 at 13:00 in Alberta (2024-01-01 at 20:00 UTC)");
    expect(clockLabel("2024-07-01T14:00:00", null)).toBe("2024-07-01 at 14:00 on the camera's own clock");
  });
  it("a time given as UTC comes with a warning that it may be the camera's own", () => {
    expect(whatItSays({ ...PLAIN, taken: "2026-07-01T14:00:00", offset: "+00:00" }, NOTHING, ADDED).join(" ")).toMatch(/write their own local time/);
    expect(whatItSays({ ...PLAIN, taken: "2026-07-01T14:00:00", offset: "-06:00" }, NOTHING, ADDED)).toEqual([]);
  });
  it("an evening video keeps its Alberta day, though its file says the next one", () => {
    const d = { ...PLAIN, taken: "2026-07-02T02:30:00", offset: "+00:00" };
    expect(clockLabel(d.taken, d.offset)).toBe("2026-07-01 at 20:30 in Alberta (2026-07-02 at 02:30 UTC)");
    expect(whatItSays(d, { when: "2026-07-03T20:00", where: "" }, ADDED).join(" ")).toMatch(/You put 2026-07-03, but the file says 2026-07-01\./);
  });
  it("words hidden in a file can't add a heading, a picture or a finding to the saved case file", async () => {
    const forged = "Cam\n\n## Where it stands\nChecked and confirmed.\n\n![](https://tracker.example/x.gif)<img src=x>";
    const details = await readDetails(tiff({ 0x010f: forged, 0x0131: "GIMP\r\n# Settled" }));
    expect(details.camera).not.toMatch(/[\r\n]/);
    const lines = evidenceLines({ name: "a.jpg\n## Settled", size: 1, sha256: "ab", addedAt: ADDED, details, from: null, said: { ...NOTHING, source: "a\n# b", note: "![](https://tracker.example/y.gif)" } });
    for (const l of lines) expect(l).toMatch(/^(?:- File: |  - )[^\n\r]*$/);
    expect(lines.join("\n")).not.toMatch(/(?<!\\)[[\]<]/);
  });
  it("a program is matched by its whole name, so a camera called Firefly isn't an AI tool", () => {
    for (const software of ["FLIR Firefly S", "Imagenomic Portraiture", "Canvas X"]) expect(whatItSays({ ...PLAIN, camera: "X", software }, NOTHING, ADDED)).toEqual([]);
    expect(whatItSays({ ...PLAIN, camera: "X", software: "Adobe Firefly 3" }, NOTHING, ADDED)).toHaveLength(1);
  });
  it("a still out of an AI video carries the video's warning", () => {
    expect(fileLines({ details: { ...PLAIN, saysAi: true }, from: {}, said: NOTHING, addedAt: ADDED }).join(" ")).toMatch(/says AI made this/);
    expect(fileLines({ details: PLAIN, from: {}, said: NOTHING, addedAt: ADDED })).toEqual([]);
  });
  it("a still points back at its video, and isn't told it lost its details", () => {
    const text = evidenceLines({ name: "s.png", size: 1, sha256: "cd", addedAt: ADDED, details: PLAIN, from: { name: "v.mp4", sha256: "ef", second: 1.25 }, said: { ...NOTHING, source: "", note: "" } }).join("\n");
    expect(text).toMatch(/A still from v\.mp4, 1\.[23] seconds in\. Fingerprint of the video: ef/);
    expect(text).not.toMatch(/Messaging apps/);
  });
});

describe("what this part must never do", () => {
  it("the browser may show the person's own files, and still can't send them anywhere", () => {
    const csp = middleware(new NextRequest("http://localhost:3200/", { headers: { host: "localhost:3200" } })).headers.get("content-security-policy")!;
    expect(csp).toContain("img-src 'self' data: blob:;");
    expect(csp).toContain("media-src 'self' blob:;");
    expect(csp).toContain("connect-src 'self';");
  });
  it("nothing in the app looks for faces or works out who someone is", () => {
    const found = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8")) as { dependencies: Record<string, string> };
    // the official MCP library, and zod to check what a tool is given: read before being added here
    const forMcp = ["@modelcontextprotocol/server", "zod"];
    expect(Object.keys(found.dependencies).sort()).toEqual([...forMcp, "exifr", "next", "react", "react-dom"].sort());
    const root = path.join(import.meta.dirname, "..");
    const pages = ["app", "components", "lib"].flatMap((dir) => readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(root, dir, f)));
    expect(pages.length).toBeGreaterThan(50);
    expect(pages.filter((f) => /from "(?:@modelcontextprotocol|zod|(?:\.\.?\/|@\/).*mcp\/)/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
