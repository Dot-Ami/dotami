import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

import { CsvParser } from "../lib/money/csv.ts";
import { SOURCES, type DataSource } from "../lib/money/sources.ts";

/**
 * Downloads the public files into data/raw/, one request each, with the pause each site asks for.
 * A file already there is kept (`--refresh` fetches again). data/manifest.json records when each
 * was fetched, its size and its SHA-256, so anyone can check they built from the same bytes.
 *
 * Behind a proxy, run with NODE_USE_ENV_PROXY=1.
 */
const DATA = path.join(import.meta.dirname, "..", "data");
const RAW = path.join(DATA, "raw");
const MANIFEST = path.join(DATA, "manifest.json");
const AGENT = "civic-trace-prototype (public records research; one request per file)";

export interface ManifestEntry {
  id: string;
  url: string;
  fetchedAt: string;
  bytes: number;
  /** SHA-256 of the file as the government served it, before any filtering. */
  sha256: string;
  /** Set when only some rows were kept on disk. */
  keptRows?: number;
  servedRows?: number;
}

const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

async function open(source: DataSource): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(source.url, { headers: { "user-agent": AGENT }, redirect: "follow" });
    if (response.ok && response.body) return response;
    // Alberta's server sometimes answers 500 under load; it recovers. Anything else is a real answer.
    if (response.status < 500 || attempt === 4) throw new Error(`${source.id}: the site answered ${response.status}`);
    await wait(source.wait * attempt * 2);
  }
}

/** Keeps a federal row only when the vendor's postal code is in Alberta (they all start with T). */
function albertaOnly() {
  const parser = new CsvParser();
  let postal = -1;
  const counts = { served: 0, kept: 0 };
  const quote = (field: string) => (/[",\n\r]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field);
  const take = (records: string[][]) =>
    records
      .filter((record) => {
        if (postal === -1) {
          postal = record.findIndex((name) => name.replace(/^\uFEFF/, "") === "vendor_postal_code");
          if (postal === -1) throw new Error("ca-contracts: the file no longer has a vendor_postal_code column");
          return true;
        }
        counts.served += 1;
        const alberta = (record[postal] ?? "").trim().toUpperCase().startsWith("T");
        if (alberta) counts.kept += 1;
        return alberta;
      })
      .map((record) => `${record.map(quote).join(",")}\n`)
      .join("");
  return { counts, push: (text: string) => take(parser.push(text)), end: () => take(parser.end()) };
}

async function download(source: DataSource): Promise<ManifestEntry> {
  const response = await open(source);
  const target = path.join(RAW, source.file);
  const partial = `${target}.partial`; // renamed only when whole, so a broken download is never read
  const out = createWriteStream(partial);
  const hash = createHash("sha256");
  const filter = source.id === "ca-contracts" ? albertaOnly() : null;
  const decoder = new TextDecoder("utf-8");
  let bytes = 0;
  const write = (data: string | Uint8Array) => (out.write(data) ? undefined : new Promise<void>((resolve) => out.once("drain", resolve)));
  for await (const chunk of Readable.fromWeb(response.body as never) as AsyncIterable<Uint8Array>) {
    hash.update(chunk);
    bytes += chunk.length;
    if (!filter) await write(chunk);
    else await write(filter.push(decoder.decode(chunk, { stream: true })));
  }
  if (filter) await write(filter.push(decoder.decode()) + filter.end());
  await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
  // Alberta's "current year" service can answer 200 with an error page; a disclosure file never starts with "<".
  if (source.file.endsWith(".csv") && !filter && readFileSync(partial, "utf8").trimStart().startsWith("<")) {
    throw new Error(`${source.id}: the site sent a web page instead of data`);
  }
  renameSync(partial, target);
  return {
    id: source.id,
    url: source.url,
    fetchedAt: new Date().toISOString(),
    bytes,
    sha256: hash.digest("hex"),
    ...(filter ? { keptRows: filter.counts.kept, servedRows: filter.counts.served } : {}),
  };
}

const refresh = process.argv.includes("--refresh");
mkdirSync(RAW, { recursive: true });
const manifest: Record<string, ManifestEntry> = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {};
const byHost = new Map<string, DataSource[]>();
for (const source of SOURCES) {
  if (!refresh && manifest[source.id] && existsSync(path.join(RAW, source.file))) continue;
  const host = new URL(source.url).host;
  byHost.set(host, [...(byHost.get(host) ?? []), source]);
}
if (byHost.size === 0) console.log("Every file is already here. Use --refresh to fetch them again.");

const failures: string[] = [];
// Different sites at the same time; files from one site one after another, with its pause between.
await Promise.all(
  [...byHost.values()].map(async (sources) => {
    for (const [i, source] of sources.entries()) {
      if (i > 0) await wait(source.wait);
      try {
        manifest[source.id] = await download(source);
        writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
        console.log(`${source.title}: ${(manifest[source.id].bytes / 1e6).toFixed(1)} MB`);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
  }),
);
if (failures.length) {
  console.error(`Not downloaded:\n  ${failures.join("\n  ")}\nRun it again to retry only these.`);
  process.exit(1);
}
