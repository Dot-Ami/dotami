import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { DB_FILE } from "../lib/money/db.ts";
import { Trouble } from "./shared.ts";

/**
 * The only way out. Everything the outside server asks for passes through here, so these hold
 * whatever a model asks: only these sites, only over https, no redirects to anywhere else, one
 * request at a time with the pause each site asks for, and a stop when a site says to slow down.
 */
interface Site {
  name: string;
  /** Seconds between requests. open.canada.ca's robots.txt asks for 20 and bars any address with "&sort" in it. */
  pause: number;
}
export const SITES: Readonly<Record<string, Site>> = {
  "open.canada.ca": { name: "Canada's open data site", pause: 20 },
  "api.gleif.org": { name: "GLEIF, the register of legal entity identifiers", pause: 2 },
  "web.archive.org": { name: "The Wayback Machine", pause: 5 },
};

const AGENT = "civic-trace-prototype (public records research)";
const TIMEOUT = 30_000;
const LONGEST_WAIT = 25_000;
const LARGEST = 8_000_000;
const SLOW_DOWN = 10 * 60_000;
const KEEP = 6 * 3_600_000;

type Fetch = (url: URL, init: RequestInit) => Promise<Response>;
export interface Tools {
  fetch: Fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** When each site may next be asked. Kept in a file, so starting the server again doesn't cut a pause short. */
  times: string;
}
const REAL: Tools = {
  fetch: (url, init) => fetch(url, init),
  now: Date.now,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  times: path.join(path.dirname(DB_FILE), "outside-times.json"),
};

export type Ask = (address: URL, signal?: AbortSignal) => Promise<{ data: unknown; readAt: string }>;

export function politeAsk(tools: Tools = REAL): Ask {
  const { fetch, now, sleep, times } = tools;
  const kept = new Map<string, { data: unknown; readAt: string; until: number }>();
  const lines = new Map<string, Promise<unknown>>();
  let next: Record<string, number> = {};
  try {
    next = JSON.parse(readFileSync(times, "utf8")) as Record<string, number>;
  } catch {
    // No file yet, or one that can't be read: nothing has been asked.
  }
  const setNext = (host: string, at: number) => {
    next[host] = at;
    mkdirSync(path.dirname(times), { recursive: true });
    writeFileSync(times, JSON.stringify(next));
  };

  async function request(address: URL, site: Site, signal?: AbortSignal) {
    const host = address.hostname;
    const wait = Math.min(next[host] ?? 0, now() + SLOW_DOWN) - now();
    if (wait > LONGEST_WAIT) throw new Trouble(`${site.name} needs a rest. Try again in about ${Math.ceil(wait / 60_000)} minutes.`);
    if (wait > 0) await sleep(wait);
    signal?.throwIfAborted();
    setNext(host, now() + site.pause * 1000);
    let response: Response;
    try {
      const timeout = AbortSignal.timeout(TIMEOUT);
      response = await fetch(address, { headers: { "user-agent": AGENT, accept: "application/json" }, redirect: "manual", credentials: "omit", signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch {
      signal?.throwIfAborted();
      throw new Trouble(`${site.name} couldn't be reached. Nothing was found out either way.`);
    } finally {
      setNext(host, now() + site.pause * 1000); // the pause counts from the end of a slow answer
    }
    if (response.status === 429 || response.status === 503) {
      setNext(host, now() + SLOW_DOWN);
      throw new Trouble(`${site.name} asked us to slow down. Try again in 10 minutes.`);
    }
    if (response.status === 404) return null;
    if (response.status >= 300 && response.status < 400) throw new Trouble(`${site.name} has moved this. The tool needs updating.`);
    if (!response.ok) throw new Trouble(`${site.name} answered with an error (${response.status}). Nothing was found out either way.`);
    const text = await read(response, site);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Trouble(`${site.name} sent something this tool can't read. Nothing was found out either way.`);
    }
  }

  return (address, signal) => {
    const site = Object.hasOwn(SITES, address.hostname) ? SITES[address.hostname] : undefined;
    if (!site || address.protocol !== "https:" || address.port || address.username || address.password) throw new Trouble("That site isn't on this tool's list.");
    if (address.searchParams.has("sort")) throw new Trouble("The site doesn't allow sorted requests from programs.");
    const id = address.href;
    const line = (lines.get(address.hostname) ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        const before = kept.get(id);
        if (before && before.until > now()) return { data: before.data, readAt: before.readAt };
        const data = await request(address, site, signal);
        const answer = { data, readAt: new Date(now()).toISOString().slice(0, 10) };
        if (kept.size > 200) kept.clear();
        kept.set(id, { ...answer, until: now() + KEEP });
        return answer;
      });
    lines.set(address.hostname, line);
    return line;
  };
}

async function read(response: Response, site: Site): Promise<string> {
  const decoder = new TextDecoder();
  let [text, size] = ["", 0];
  if (!response.body) return text;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > LARGEST) throw new Trouble(`${site.name} sent more than this tool can read.`);
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
