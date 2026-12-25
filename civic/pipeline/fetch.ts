import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { createGzip } from "node:zlib";

import { CsvParser } from "../lib/money/csv.ts";
import { ROLE_SOURCES, SOURCES, type DataSource } from "../lib/money/sources.ts";
import { readXlsx } from "../lib/money/xlsx.ts";
import { legislatures, listUrl, memberIds, memberNames, memberRoles, memberUrl, representRoles, trusteeRoles } from "../lib/roles/read.ts";
import type { Role } from "../lib/roles/rules.ts";
import { albertaDay } from "../lib/today.ts";

/**
 * Downloads the public files into data/raw/, one request each, with the pause each site asks for.
 * A file already there is kept (`--refresh` fetches again what wasn't fetched today). data/manifest.json records when each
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
  /** SHA-256 of the file as the government served it, before any filtering. For public offices, of what was kept. */
  sha256: string;
  /** Set when only some rows were kept on disk. */
  keptRows?: number;
  servedRows?: number;
}

const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

async function open(source: DataSource, url = source.url): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: { "user-agent": AGENT }, redirect: "follow" });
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
  const saved = createWriteStream(partial);
  // The charity files run to 40 MB each and there are three dozen, so they are kept compressed.
  const out = source.file.endsWith(".gz") ? createGzip() : saved;
  const finished = new Promise<void>((resolve, reject) => saved.on("finish", resolve).on("error", reject));
  if (out !== saved) out.pipe(saved);
  const hash = createHash("sha256");
  const filter = source.id === "ca-contracts" ? albertaOnly() : null;
  const decoder = new TextDecoder("utf-8");
  let bytes = 0;
  let first: Buffer | undefined;
  const write = (data: string | Uint8Array) => (out.write(data) ? undefined : new Promise<void>((resolve) => out.once("drain", resolve)));
  for await (const chunk of Readable.fromWeb(response.body as never) as AsyncIterable<Uint8Array>) {
    first ??= Buffer.from(chunk.subarray(0, 200));
    hash.update(chunk);
    bytes += chunk.length;
    if (!filter) await write(chunk);
    else await write(filter.push(decoder.decode(chunk, { stream: true })));
  }
  if (filter) await write(filter.push(decoder.decode()) + filter.end());
  out.end();
  await finished;
  // Alberta's "current year" service can answer 200 with an error page; a disclosure file never starts with "<".
  const start = first?.toString("utf8").trimStart();
  if (source.file.includes(".csv") && !filter && (!start || start.startsWith("<"))) {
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

/**
 * Public offices. The pages are read in memory and only the offices are saved (lib/roles/read.ts).
 * The Assembly has a page for each member, about 250 since 2014, so with its pause that one takes
 * about 20 minutes. What has been read is kept as it goes, and a run cut short picks up from there.
 */
async function downloadRoles(source: DataSource): Promise<ManifestEntry> {
  const target = path.join(RAW, source.file);
  let roles: Role[];
  if (source.id === "ab-offices") {
    const partial = `${target}.partial`;
    const page = async (url: string) => {
      const html = await (await open(source, url)).text();
      await wait(source.wait);
      return html;
    };
    const everyone = await page(source.url);
    const names = memberNames(everyone);
    const ids = new Set<string>();
    for (const n of legislatures(everyone)) for (const id of memberIds(await page(listUrl(n)))) ids.add(id);
    const today = albertaDay(new Date());
    const kept = existsSync(partial) ? (JSON.parse(readFileSync(partial, "utf8")) as { day: string; done: Record<string, Role[]> }) : null;
    const done = kept?.day === today ? kept.done : {};
    for (const id of ids) {
      if (done[id]) continue;
      const name = names.get(id);
      if (!name) throw new Error(`${source.id}: member ${id} isn't in the list of everyone`);
      done[id] = memberRoles(await page(memberUrl(id)), id, name);
      writeFileSync(partial, JSON.stringify({ day: today, done }));
    }
    roles = [...ids].flatMap((id) => done[id]);
    rmSync(partial, { force: true });
  } else {
    const body = Buffer.from(await (await open(source)).arrayBuffer());
    roles = source.id.startsWith("ab-trustees") ? trusteeRoles(readXlsx(body), { source: source.id, elected: "2025-10", page: source.page }) : representRoles(body.toString("utf8"), source.id, source.page);
  }
  if (roles.length === 0) throw new Error(`${source.id}: nobody was read from it, so the list already here is kept`);
  const text = `${JSON.stringify(roles, null, 1)}\n`;
  writeFileSync(target, text);
  return { id: source.id, url: source.url, fetchedAt: new Date().toISOString(), bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex"), keptRows: roles.length };
}

const offices = process.argv.includes("--offices"); // only who holds office, read again: about 25 minutes, with the Assembly's pauses
const refresh = offices || process.argv.includes("--refresh");
mkdirSync(RAW, { recursive: true });
const manifest: Record<string, ManifestEntry> = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {};
const byHost = new Map<string, DataSource[]>();
for (const source of [...SOURCES, ...ROLE_SOURCES]) {
  if (offices && source.id !== "ab-mlas" && !ROLE_SOURCES.includes(source)) continue;
  // What was fetched today is kept even on a refresh, so running it again after a failure asks only for what is missing.
  const have = manifest[source.id] && existsSync(path.join(RAW, source.file));
  if (have && (!refresh || albertaDay(new Date(manifest[source.id].fetchedAt)) === albertaDay(new Date()))) continue;
  const host = new URL(source.url).host;
  byHost.set(host, [...(byHost.get(host) ?? []), source]);
}
if (byHost.size === 0) console.log(refresh ? "Every file was already fetched today." : "Every file is already here. To fetch them again: npm run data:refresh. For only the lists of who holds office: npm run data:offices.");

const failures: string[] = [];
// Different sites at the same time; files from one site one after another, with its pause between.
await Promise.all(
  [...byHost.values()].map(async (sources) => {
    for (const [i, source] of sources.entries()) {
      if (i > 0) await wait(source.wait);
      try {
        manifest[source.id] = await (ROLE_SOURCES.includes(source) ? downloadRoles(source) : download(source));
        writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
        console.log(`${source.title}: ${ROLE_SOURCES.includes(source) ? `${manifest[source.id].keptRows} offices` : `${(manifest[source.id].bytes / 1e6).toFixed(1)} MB`}`);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
  }),
);
if (failures.length) {
  console.error(`Not downloaded:\n  ${failures.join("\n  ")}\nThe rest is saved. Run the same command again today to retry only these, or npm run data:build to go on without them.`);
  process.exit(1);
}
