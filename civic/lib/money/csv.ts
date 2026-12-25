import { type ReadStream, createReadStream, openSync, readFileSync, readSync, closeSync } from "node:fs";
import { createGunzip, gunzipSync } from "node:zlib";

/**
 * Reads a CSV file one record at a time, so a 30 MB disclosure file never sits in memory whole.
 * Handles quoted fields, doubled quotes and line breaks inside quotes. The government files mix
 * encodings from year to year: a file that isn't valid UTF-8 is read as Windows-1252.
 */
export type Row = Record<string, string>;

function encodingOf(path: string): "utf-8" | "windows-1252" {
  const fd = openSync(path, "r");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const buffer = Buffer.alloc(1 << 20);
  try {
    for (let read = readSync(fd, buffer, 0, buffer.length, null); read > 0; read = readSync(fd, buffer, 0, buffer.length, null)) {
      decoder.decode(buffer.subarray(0, read), { stream: true });
    }
    decoder.decode();
    return "utf-8";
  } catch {
    return "windows-1252";
  } finally {
    closeSync(fd);
  }
}

/** pipe() leaves an error on the file unheard, which would end the program instead of the reader. */
function unpacked(file: ReadStream) {
  const out = createGunzip();
  file.on("error", (error) => out.destroy(error));
  return file.pipe(out);
}

/** A name ending in .gz is unpacked as it is read, and has to be UTF-8. */
export async function* readCsv(path: string): AsyncGenerator<Row> {
  const packed = path.endsWith(".gz");
  const decoder = packed ? new TextDecoder("utf-8", { fatal: true }) : new TextDecoder(encodingOf(path));
  let header: string[] | null = null;
  const parser = new CsvParser();
  const emit = function* (records: string[][]): Generator<Row> {
    for (const record of records) {
      if (!header) {
        header = record.map((name) => name.replace(/^\uFEFF/, "").trim());
        continue;
      }
      // A trailing comma leaves an unnamed last column, and a blank line one empty field.
      if (record.length === 1 && record[0] === "") continue;
      const row: Row = {};
      header.forEach((name, i) => name && (row[name] = record[i] ?? ""));
      yield row;
    }
  };
  for await (const chunk of packed ? unpacked(createReadStream(path)) : createReadStream(path)) yield* emit(parser.push(decoder.decode(chunk as Buffer, { stream: true })));
  yield* emit(parser.push(decoder.decode()));
  yield* emit(parser.end());
}

/** The same for a file kept compressed. The charity files are 40 MB at most, so each is read whole. */
export function* readCsvGz(path: string): Generator<Row> {
  const bytes = gunzipSync(readFileSync(path));
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  const parser = new CsvParser();
  let header: string[] | null = null;
  for (let at = 0; at <= text.length; at += 1 << 16) {
    const records = at + (1 << 16) > text.length ? [...parser.push(text.slice(at)), ...parser.end()] : parser.push(text.slice(at, at + (1 << 16)));
    for (const record of records) {
      if (!header) header = record.map((name) => name.trim());
      else if (record.length > 1) yield Object.fromEntries(header.map((name, i) => [name, record[i] ?? ""]));
    }
  }
}

/** The state machine behind readCsv, fed in pieces of any size (a quote or line break may straddle two). */
export class CsvParser {
  private field = "";
  private record: string[] = [];
  private quoted = false;
  private afterQuote = false;

  push(text: string): string[][] {
    const out: string[][] = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (this.quoted) {
        if (this.afterQuote) {
          this.afterQuote = false;
          if (c === '"') {
            this.field += '"';
            continue;
          }
          this.quoted = false; // the quote just before closed the field; fall through to read c normally
        } else if (c === '"') {
          this.afterQuote = true;
          continue;
        } else {
          this.field += c;
          continue;
        }
      }
      if (c === '"' && this.field === "") this.quoted = true;
      else if (c === ",") this.endField();
      else if (c === "\n") {
        this.endField();
        out.push(this.record);
        this.record = [];
      } else if (c !== "\r") this.field += c;
    }
    return out;
  }

  end(): string[][] {
    if (this.field === "" && this.record.length === 0) return [];
    this.endField();
    const last = this.record;
    this.record = [];
    return [last];
  }

  private endField() {
    this.record.push(this.field);
    this.field = "";
    this.quoted = false;
    this.afterQuote = false;
  }
}

/** "6/22/2015 12:00:00 AM" (Alberta's files) → "2015-06-22"; ISO dates pass through; null if neither. */
export function isoDate(value: string): string | null {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(value.trim());
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return iso ? iso[1] : null;
}

/** Dollars as whole cents, so sums are exact. Null for anything that isn't a number. */
export function cents(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, "");
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}
