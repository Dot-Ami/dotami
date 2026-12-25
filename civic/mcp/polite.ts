import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { DB_FILE } from "../lib/money/db.ts";
import { albertaDay } from "../lib/today.ts";
import { Trouble } from "./shared.ts";

/**
 * The only way out. Everything the outside server asks for passes through here, so these hold
 * whatever a model asks: only these sites, only over https, no redirects to anywhere else, one
 * request at a time with the pause each site asks for, and a stop when a site says to slow down.
 * Claude Code and Claude Desktop each start a server of their own, so the pauses are kept in a file
 * that every copy on this computer reads and writes.
 */
interface Site {
  name: string;
  /** Seconds between requests. open.canada.ca's robots.txt asks for 20 and bars any address with "&sort" in it. */
  pause: number;
  /** It answers with a web page, which is handed on as text. */
  page?: true;
  /** It takes its question in a form, not in the address. A form only asks: nothing is stored there. */
  form?: true;
}
export const SITES: Readonly<Record<string, Site>> = {
  "open.canada.ca": { name: "Canada's open data site", pause: 20 },
  "api.gleif.org": { name: "GLEIF, the register of legal entity identifiers", pause: 2 },
  "web.archive.org": { name: "The Wayback Machine", pause: 5 },
  "offshoreleaks.icij.org": { name: "The Offshore Leaks Database", pause: 5, form: true },
  "api.a2aj.ca": { name: "A2AJ, which collects court decisions", pause: 5 },
  "www.alberta.ca": { name: "Alberta's news site", pause: 10, page: true },
};

const AGENT = "civic-trace-prototype (public records research)";
const TIMEOUT = 30_000;
/** A longer wait than this is said out loud instead. A program such as Claude stops waiting for a tool after 90 seconds. */
const LONGEST_WAIT = 25_000;
const LONGEST_LINE = 45_000;
/** While another copy of this server has the turn, how often to see whether it is done. */
const LOOK_AGAIN = 5_000;
const LARGEST = 8_000_000;
const SLOW_DOWN = 10 * 60_000;
/** The longest rest a site can ask for that we believe. A saved time further off than this came from a wrong clock. */
const LONGEST_REST = 6 * 3_600_000;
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

/** The site has no page at that address. Only the caller knows whether that means "no such record" or "the address has moved". */
export class Missing extends Trouble {}

/** `form` is for the one site that takes its question that way. */
export interface Ask {
  (address: URL, signal?: AbortSignal, form?: Record<string, string>): Promise<{ data: unknown; readAt: string }>;
  /** Drops a kept answer that turned out not to be readable, so the next call asks the site again. */
  forget?: (address: URL, form?: Record<string, string>) => void;
}
const questionOf = (address: URL, form?: Record<string, string>) => (form ? `${address.href} ${JSON.stringify(form)}` : address.href);

const minutes = (ms: number) => {
  const n = Math.max(1, Math.ceil(ms / 60_000));
  return `about ${n} minute${n === 1 ? "" : "s"}`;
};

export function politeAsk(tools: Tools = REAL): Ask {
  const { fetch, now, sleep, times } = tools;
  const kept = new Map<string, { data: unknown; readAt: string; until: number }>();
  const lines = new Map<string, { last: Promise<unknown>; waiting: number }>();

  /** The saved times, whatever state the file is in. No file, or one that can't be read, means nothing has been asked. */
  const load = (): Record<string, number> => {
    try {
      const saved = Object.entries((JSON.parse(readFileSync(times, "utf8")) as Record<string, unknown> | null) ?? {});
      return Object.fromEntries(saved.flatMap(([host, at]) => (typeof at !== "number" ? [] : [[host, at > now() + LONGEST_REST ? now() + SLOW_DOWN : at]])));
    } catch {
      return {};
    }
  };
  /** Changes the saved times with every other copy of this server kept out for the moment it takes. */
  const change = <T>(edit: (next: Record<string, number>) => T): T => {
    try {
      mkdirSync(path.dirname(times), { recursive: true });
      return locked(`${times}.lock`, () => {
        const next = load();
        const result = edit(next);
        writeFileSync(`${times}.new`, JSON.stringify(next));
        renameSync(`${times}.new`, times);
        return result;
      });
    } catch {
      throw new Trouble(`This computer won't let the tool save when it last asked a site, so it asked nothing. Check that this folder can be written to: ${path.dirname(times)}`);
    }
  };
  const notBefore = (host: string, at: number) => change((next) => void (next[host] = Math.max(next[host] ?? 0, at)));
  /** Takes the next turn at a site and gives 0, or gives how long until there is one. The turn is held for as long as an answer can take, so another copy never asks while this one is waiting. */
  const takeTurn = (host: string, pause: number) =>
    change((next) => {
      const wait = Math.max(0, (next[host] ?? 0) - now());
      if (wait === 0) next[host] = now() + TIMEOUT + pause;
      return wait;
    });
  /** Gives the turn back: the pause counts from the end of the answer. A longer rest, which only a site can have asked for, stays. */
  const endTurn = (host: string, pause: number) => change((next) => void ((next[host] ?? 0) <= now() + TIMEOUT + pause && (next[host] = now() + pause)));

  async function request(address: URL, site: Site, signal?: AbortSignal, form?: Record<string, string>) {
    const host = address.hostname;
    const pause = site.pause * 1000;
    // Asked again after each sleep: another copy may have taken the turn, given it back early, or been told to slow down.
    for (let wait = takeTurn(host, pause), waited = 0; wait > 0; wait = takeTurn(host, pause)) {
      const next = Math.min(wait, LOOK_AGAIN);
      if (wait > TIMEOUT + pause || waited + next > LONGEST_WAIT) throw new Trouble(`${site.name} needs a rest, so it wasn't asked. Nothing was found out either way. Try again in ${minutes(wait)}.`);
      await sleep(next);
      waited += next;
      signal?.throwIfAborted();
    }
    let response: Response;
    let text: string;
    try {
      const timeout = AbortSignal.timeout(TIMEOUT);
      response = await fetch(address, { ...(form ? { method: "POST", body: new URLSearchParams(form) } : {}), headers: { "user-agent": AGENT, accept: site.page ? "text/html" : "application/json" }, redirect: "manual", credentials: "omit", signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      text = response.ok ? await read(response, site) : "";
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof Trouble) throw error;
      throw new Trouble(`${site.name} couldn't be reached. Nothing was found out either way.`);
    } finally {
      endTurn(host, pause);
    }
    if (response.status === 429 || response.status === 503) {
      const header = response.headers.get("retry-after") ?? "";
      const asked = Number(header) * 1000 || Date.parse(header) - now() || 0; // seconds, or a date
      const rest = Math.min(LONGEST_REST, Math.max(SLOW_DOWN, asked));
      notBefore(host, now() + rest);
      throw new Trouble(`${site.name} asked us to slow down. Nothing was found out either way. Try again in ${minutes(rest)}.`);
    }
    if (response.status === 404) throw new Missing(`${site.name} has nothing at the address this tool asks for. Nothing was found out either way, and the tool may need updating.`);
    if (response.status >= 300 && response.status < 400) throw new Trouble(`${site.name} has moved this. Nothing was found out either way, and the tool needs updating.`);
    if (!response.ok) throw new Trouble(`${site.name} answered with an error (${response.status}). Nothing was found out either way.`);
    if (site.page) return text;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Trouble(`${site.name} sent something this tool can't read. Nothing was found out either way.`);
    }
  }

  const ask: Ask = async (address, signal, form) => {
    const host = address.hostname;
    const site = Object.hasOwn(SITES, host) ? SITES[host] : undefined;
    if (!site || address.protocol !== "https:" || address.port || address.username || address.password) throw new Trouble("That site isn't on this tool's list.");
    if (form && !site.form) throw new Trouble("That site isn't asked with a form.");
    const question = questionOf(address, form);
    if (address.searchParams.has("sort")) throw new Trouble("The site doesn't allow sorted requests from programs.");
    const before = () => {
      const answer = kept.get(question);
      return answer && answer.until > now() ? { data: answer.data, readAt: answer.readAt } : null;
    };
    const known = before();
    if (known) return known;
    const line = lines.get(host) ?? { last: Promise.resolve(), waiting: 0 };
    lines.set(host, line);
    const [saved, pause] = [Math.max(0, (load()[host] ?? 0) - now()), site.pause * 1000];
    const expected = (saved > TIMEOUT + pause ? saved : Math.min(saved, pause)) + line.waiting * pause; // a turn being held usually ends long before its time is up
    if (line.waiting > 0 && expected > LONGEST_LINE) throw new Trouble(`${site.name} is already being asked several things, one at a time, so this one wasn't asked. Nothing was found out either way. Try it again in ${minutes(expected)}.`);
    line.waiting += 1;
    const turn = line.last
      .catch(() => undefined)
      .then(async () => {
        const asked = before(); // the call ahead may have asked the same thing
        if (asked) return asked;
        const data = await request(address, site, signal, form);
        const answer = { data, readAt: albertaDay(new Date(now())) };
        if (kept.size > 200) kept.clear();
        kept.set(question, { ...answer, until: now() + KEEP });
        return answer;
      })
      .finally(() => void (line.waiting -= 1));
    line.last = turn;
    return turn;
  };
  ask.forget = (address, form) => void kept.delete(questionOf(address, form));
  return ask;
}

/** Runs something while holding a lock file. A lock left behind by a program that stopped is taken over after two seconds. */
function locked<T>(lock: string, run: () => T): T {
  for (let tries = 0; ; tries++) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch (error) {
      if (tries > 300 || !["EEXIST", "EPERM", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      if (tries === 200) rmSync(lock, { force: true });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try {
    return run();
  } finally {
    rmSync(lock, { force: true });
  }
}

async function read(response: Response, site: Site): Promise<string> {
  const decoder = new TextDecoder();
  let [text, size] = ["", 0];
  if (!response.body) return text;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > LARGEST) throw new Trouble(`${site.name} sent more than this tool can read. Nothing was found out either way.`);
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
