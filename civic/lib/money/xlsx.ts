import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

/**
 * Reads the first sheet of an .xlsx file as rows of text. An .xlsx is a zip of XML files, and the
 * Blue Book's hold one plain table with no formulas, so this reads just that much: no dates, no
 * styles, no second sheet. It throws on anything it doesn't understand, because a row quietly
 * skipped would make a total wrong.
 */
export function readXlsx(from: string | Buffer): string[][] {
  const path = typeof from === "string" ? from : "the file";
  const parts = unzip(typeof from === "string" ? readFileSync(from) : from);
  const strings = parts.has("xl/sharedStrings.xml") ? [...parts.get("xl/sharedStrings.xml")!.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textIn(m[1] ?? "")) : [];
  const sheet = parts.get("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error(`${path}: no first sheet`);
  const rows: string[][] = [];
  for (const [, body] of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: string[] = [];
    for (const [, attributes, content = ""] of (body ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = /\br="([A-Z]+)\d+"/.exec(attributes);
      const column = at ? columnNumber(at[1]) : row.length;
      const type = /\bt="(\w+)"/.exec(attributes)?.[1] ?? "n";
      const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(content)?.[1];
      while (row.length < column) row.push("");
      if (type === "s") {
        const shared = strings[Number(value)];
        if (shared === undefined) throw new Error(`${path}: text number ${value} is missing`);
        row[column] = shared;
      } else if (type === "inlineStr") row[column] = textIn(content);
      else if (type === "n" || type === "str") row[column] = unescape(value ?? "");
      else throw new Error(`${path}: a cell of a kind this reader doesn't know (${type})`);
    }
    rows.push(row);
  }
  return rows;
}

/** A cell's text can be split into runs, each in its own <t>. Phonetic hints (<rPh>) are not part of it. */
const textIn = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1])).join("");

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (text: string) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, decimal, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : decimal ? String.fromCodePoint(Number(decimal)) : (NAMED[name] ?? all)));

const columnNumber = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** The XML files inside a zip, by name. Sizes come from the list at the end of the file, which is always complete. */
function unzip(file: Buffer): Map<string, string> {
  const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error("not a zip file, so not an .xlsx");
  const parts = new Map<string, string>();
  let at = file.readUInt32LE(end + 16);
  for (let i = file.readUInt16LE(end + 10); i > 0; i--) {
    const [method, size, nameLength, extra, comment, local] = [file.readUInt16LE(at + 10), file.readUInt32LE(at + 20), file.readUInt16LE(at + 28), file.readUInt16LE(at + 30), file.readUInt16LE(at + 32), file.readUInt32LE(at + 42)];
    const name = file.toString("utf8", at + 46, at + 46 + nameLength);
    if (/^xl\/(?:sharedStrings|worksheets\/sheet1)\.xml$/.test(name)) {
      const from = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
      const packed = file.subarray(from, from + size);
      if (method !== 0 && method !== 8) throw new Error(`${name}: packed in a way this reader doesn't know`);
      parts.set(name, (method === 8 ? inflateRawSync(packed) : packed).toString("utf8"));
    }
    at += 46 + nameLength + extra + comment;
  }
  return parts;
}
