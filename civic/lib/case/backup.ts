"use client";

import { readDetails, sha256 } from "../evidence/details";
import { pictureLikeness } from "../evidence/picture";
import type { EvidenceItem } from "../evidence/store";
import { isId, readCase, renamed, type CaseDoc } from "./model";
import { safeName } from "./police";
import { filesOf, type Step } from "./steps";
import { makeZip, readZip, type Entry } from "./zip";

/**
 * One file with everything in it: the case, its history, and every photo and video as it was given.
 * Opening one always makes a new case, so an old backup can't write over newer work.
 */
const FORMAT = "civic-trace-case";
type Line = Pick<Step, "at" | "words" | "undone">;

export async function makeBackup(doc: CaseDoc, items: EvidenceItem[], getFile: (id: string) => Promise<Blob | null>, history: Line[]): Promise<{ zip: Blob; missing: string[] }> {
  const at = new Date();
  const files: Entry[] = [];
  const kept: { item: EvidenceItem; path: string }[] = [];
  const missing: string[] = [];
  for (const [i, item] of items.entries()) {
    const file = await getFile(item.id).catch(() => null);
    if (!file) missing.push(item.name);
    else {
      const path = `files/${i + 1}/${safeName(item.name)}`;
      files.push({ name: path, data: file });
      kept.push({ item, path });
    }
  }
  const contents = JSON.stringify({ format: FORMAT, saved: at.toISOString(), doc, history: history.slice(0, 5000).map(({ at: when, words, undone }) => ({ at: when, words, undone })), files: kept }, null, 1);
  const zip = await makeZip([{ name: "case.json", data: new Blob([contents], { type: "application/json" }) }, ...files], at);
  return { zip, missing };
}

export type Opened = { ok: true; doc: CaseDoc; files: { item: EvidenceItem; file: Blob }[]; history: Line[]; damaged: string[] } | { ok: false; why: string };

const text = (v: unknown, most: number) => (typeof v === "string" ? v.slice(0, most) : "");
const day = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString());

/** Reads a backup. What each file says about itself is read again from the file, never taken from the backup's word. */
export async function openBackup(zip: Blob): Promise<Opened> {
  const inside = await readZip(zip).catch(() => null);
  if (!inside) return { ok: false, why: "This isn’t a backup from here, or it was cut short on the way." };
  const contents = await inside.get("case.json")?.();
  if (!contents) return { ok: false, why: "There is no case in this file, or that part of it is damaged." };
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(await contents.text()) as Record<string, unknown>;
  } catch {
    return { ok: false, why: "The case in this file can’t be read." };
  }
  if (raw?.format !== FORMAT) return { ok: false, why: "This isn’t a backup from here." };
  const caseId = crypto.randomUUID();
  const ids = new Map<string, string>();
  const files: { item: EvidenceItem; file: Blob }[] = [];
  const damaged: string[] = [];
  for (const entry of (Array.isArray(raw.files) ? raw.files : []).slice(0, 2000) as { item?: Partial<EvidenceItem>; path?: unknown }[]) {
    const [was, path] = [entry?.item, entry?.path];
    const name = text(was?.name, 300) || "A file";
    if (!was || !isId(was.id) || ids.has(was.id) || typeof path !== "string") continue;
    // A name with half an emoji in it is written to a zip with a stand-in for that half.
    const bytes = await (inside.get(path) ?? inside.get(path.replace(/\p{Cs}/gu, "\uFFFD")))?.();
    const type = /^(?:image|video)\/[\w.+-]{1,60}$/.test(text(was.type, 80)) ? was.type! : "";
    const file = bytes && type ? bytes.slice(0, bytes.size, type) : null;
    if (!file || (await sha256(file)) !== was.sha256) {
      damaged.push(name);
      continue;
    }
    const id = crypto.randomUUID();
    ids.set(was.id, id);
    const read = await readDetails(file);
    const { from, said } = was;
    files.push({
      file,
      item: {
        id, caseId: filesOf(caseId), name, type, size: file.size, sha256: was.sha256!, addedAt: day(was.addedAt), details: { ...read, saysAi: read.saysAi || was.details?.saysAi === true }, likeness: await pictureLikeness(file),
        from: from && /^[0-9a-f]{64}$/.test(text(from.sha256, 64)) && Number.isFinite(from.second) ? { name: text(from.name, 300), sha256: from.sha256, second: Number(from.second) } : null,
        said: { when: /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(text(said?.when, 16)) ? said!.when : "", where: text(said?.where, 200), source: text(said?.source, 300), note: text(said?.note, 1000) },
      },
    });
  }
  const doc = readCase(raw.doc, new Set(ids.keys()));
  if (!doc) return { ok: false, why: "The case in this file can’t be read." };
  // The cards get new ids too, so opening one backup twice can't mix the two.
  for (const id of Object.keys(doc.cards)) ids.set(id, crypto.randomUUID());
  const history = (Array.isArray(raw.history) ? raw.history : []).slice(0, 5000).map((h: { at?: unknown; words?: unknown; undone?: unknown }): Line => ({ at: day(h?.at), words: text(h?.words, 1500), ...(h?.undone === true ? { undone: true } : {}) })).reverse();
  // The file it came from is a backup of it, as long as every photo came through.
  return { ok: true, doc: { ...renamed(doc, ids, caseId), backedUp: damaged.length === 0 ? { at: day(raw.saved), rev: doc.rev } : null }, files, history, damaged };
}
