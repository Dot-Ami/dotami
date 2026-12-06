// Idea files: one idea saved as a `.dotami-idea` file of its own (story S2.5.51, pull request 2; the
// layout is written down, with its privacy review, in docs/architecture/idea-files.md). This is the
// wrapper: write one, read one, lock and check it. The idea's rows going out of and back into the data
// file are lib/idea-file/rows.ts. Nothing calls either yet: no screen, no menu, no route.
//
// Built from the backup file's parts (desktop/backup.mjs): a first line that names the kind, a header
// with a layout number, a fingerprint for every part, the passphrase lock that also covers the header,
// and writing beside the real name then renaming. It has a DIFFERENT first line, so a backup can never
// be mistaken for an idea file or the other way round.
//
// Layout 1:
//   12 bytes   the text "DOTAMI-IDEA\n"
//    4 bytes   header length L, unsigned 32-bit big-endian
//    L bytes   the header: UTF-8 JSON, readable without the passphrase, holding none of the person's
//              words (layout, kind, appVersion, createdAt, catalogs, parts, encryption)
//   payload    the parts, one after another, as one AES-256-GCM ciphertext (layout 1 has one part,
//              idea.json)
//   16 bytes   the GCM tag
//
// Every file is locked (the maintainer's f9 A of 2026-11-29, his rule that a backup needs a passphrase,
// kept): the writer refuses an empty passphrase and has no option around it, and the reader refuses a
// file with no lock. The key comes from the passphrase with scrypt, the same settings as the backup's
// (tests/idea-file.spec.ts compares them with a real backup's header), and the header's exact bytes are
// GCM's additional authenticated data, so a changed version number, salt or size fails the tag.
//
// An idea is words and numbers, never receipts or a database, so the file is read whole into memory and
// may be at most MAX_FILE_BYTES; a bigger one is not one DotAmi wrote.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { closeSync, fstatSync, openSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";

/** The file extension (without the dot) the app gives an idea file (the maintainer's f13 A). */
export const IDEA_FILE_EXTENSION = "dotami-idea";
/** The layout this DotAmi writes. Older layouts always open and are brought up to date; a newer one is refused. */
export const IDEA_FILE_LAYOUT = 1;
/** The catalog version the ids in a file written today belong to: the folder under lib/engines/roads/. */
export const CATALOGS_VERSION = "v2026";

const MAGIC = Buffer.from("DOTAMI-IDEA\n", "ascii");
const FIXED_BYTES = MAGIC.length + 4; // first line + header length
// The backup's lock, copied (not imported, so this file reaches no database code and loads on its own).
const SCRYPT = { N: 131072, r: 8, p: 1 };
// scrypt at N=131072, r=8 needs about 128 MB; Node's default limit is 32 MB.
const SCRYPT_MAXMEM = 256 * 1024 * 1024;
const TAG_BYTES = 16;
const SALT_BYTES = 16;
const IV_BYTES = 12;
/** The only part layout 1 has. */
const PART_NAME = "idea.json";
/** The most an idea file may be, 32 MB: words and numbers only, no receipts. */
const MAX_FILE_BYTES = 32 * 1024 * 1024;
/** Layout 1's header is a few hundred bytes; anything bigger isn't one of ours. */
const MAX_HEADER_BYTES = 64 * 1024;

/**
 * Thrown for a file the app can't use. `kind` says why, for code to branch on; `message` is written for a
 * non-technical person and says what to do.
 */
export class IdeaFileError extends Error {
  /** @param {"not-an-idea-file" | "damaged" | "needs-passphrase" | "cannot-decrypt" | "newer-layout" | "content-not-allowed"} kind @param {string} message */
  constructor(kind, message) {
    super(message);
    this.name = "IdeaFileError";
    this.kind = kind;
    /** @type {string | undefined} For a developer: the path of the first thing wrong in a content-not-allowed file. */
    this.where = undefined;
  }
}

const notAnIdeaFile = () => new IdeaFileError("not-an-idea-file", "This file isn't a DotAmi idea file.");
const damaged = () => new IdeaFileError("damaged", "This idea file is damaged, so it can't be opened. Nothing was changed.");
const needsPassphrase = () => new IdeaFileError("needs-passphrase", "This idea file is locked. Enter the passphrase you chose when you saved it.");
// GCM can't tell a wrong passphrase from a changed or truncated file: both fail the same check, so the
// message has to cover both.
const cannotDecrypt = () => new IdeaFileError("cannot-decrypt", "The passphrase is wrong, or the file is damaged. Nothing was changed.");
const newerLayout = () =>
  new IdeaFileError("newer-layout", "This idea file was saved by a newer DotAmi. Update DotAmi first, then open it. Nothing was changed.");
/** `where` names the first thing wrong, for a developer reading a test or a log; the person's words don't carry it. */
const notAllowed = (where) => {
  const error = new IdeaFileError(
    "content-not-allowed",
    "This file holds something an idea file may not hold, so it wasn't opened. Nothing was changed.",
  );
  error.where = where;
  return error;
};

// ---------------------------------------------------------------------------------------------------
// What an idea file may hold, field by field (docs/architecture/idea-files.md § 3)
// ---------------------------------------------------------------------------------------------------
//
// A file is refused if it has any property not named here or lacks one that is. There is no id in it
// anywhere (not the idea's, not a row's, not the person's) and no field for a key, a link to another
// idea, an expense record, a setting or a statement about the person: a file that carries one was not
// made by this writer. Each checker returns the path of the first thing wrong, or null.

/** The longest any one piece of the person's text may be, in characters. */
const MAX_TEXT = 1_000_000;
/** A moment exactly as `Date.prototype.toISOString` writes it, so it reads back as the same moment. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v) => typeof v === "string" && v.length <= MAX_TEXT;
const whole = (v) => Number.isSafeInteger(v);
const count = (v) => Number.isSafeInteger(v) && v >= 0;
const moment = (v) => typeof v === "string" && MOMENT.test(v) && new Date(v).toISOString() === v;
/** Whole cents as text, so no number is rounded (a figure's amount is a 64-bit integer in the data file). */
const cents = (v) => typeof v === "string" && /^-?[0-9]{1,18}$/.test(v);
/** An enum's name as the app uses it ("AB", "SERVICE"); which names exist is checked where they are used. */
const enumName = (v) => typeof v === "string" && /^[A-Z][A-Z_]{0,31}$/.test(v);

/** Plain JSON only (what a JSON column can hold), no deeper than 10 and no more than 100000 pieces. */
function plainJson(v) {
  let left = 100_000;
  const walk = (value, depth) => {
    if (depth > 10 || (left -= 1) < 0) return false;
    if (value === null || typeof value === "boolean") return true;
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value === "string") return value.length <= MAX_TEXT;
    if (Array.isArray(value)) return value.every((item) => walk(item, depth + 1));
    if (isObject(value)) return Object.values(value).every((item) => walk(item, depth + 1));
    return false;
  };
  return walk(v, 0);
}

/** @typedef {(v: any, at: string) => string | null} Checker A checker returns the path of the first thing wrong, or null. */

/** @param {(v: any) => boolean} check @returns {Checker} */
const leaf = (check) => (v, at) => (check(v) ? null : at);
/** @param {(v: any) => boolean} check @returns {Checker} */
const nullable = (check) => (v, at) => (v === null || check(v) ? null : at);
/** Null, or what `inner` (a shape, which names its own problem) accepts. @param {Checker} inner @returns {Checker} */
const nullOr = (inner) => (v, at) => (v === null ? null : inner(v, at));
/** @param {number} max @returns {Checker} */
const stringList = (max) => leaf((v) => Array.isArray(v) && v.length <= max && v.every(text));
/** @param {number} max @returns {Checker} */
const jsonList = (max) => leaf((v) => Array.isArray(v) && v.length <= max && plainJson(v));

/** A property list that must match exactly: nothing extra, nothing missing. @param {Record<string, Checker>} spec @returns {Checker} */
function shape(spec) {
  return (v, at) => {
    if (!isObject(v)) return at;
    const keys = Object.keys(v);
    for (const key of keys) if (!Object.hasOwn(spec, key)) return `${at}.${key}`;
    for (const key of Object.keys(spec)) {
      if (!Object.hasOwn(v, key)) return `${at}.${key}`;
      const problem = spec[key](v[key], `${at}.${key}`);
      if (problem) return problem;
    }
    return null;
  };
}

/**
 * A list of rows of one shape, at most `max` of them, and none twice by `identity` when given.
 * @param {Record<string, Checker>} spec @param {number} max @param {((row: any) => string) | null} [identity] @returns {Checker}
 */
function rows(spec, max, identity = null) {
  const each = shape(spec);
  return (v, at) => {
    if (!Array.isArray(v) || v.length > max) return at;
    const seen = new Set();
    for (const [i, row] of v.entries()) {
      const problem = each(row, `${at}[${i}]`);
      if (problem) return problem;
      if (identity) {
        const id = identity(row);
        if (seen.has(id)) return `${at}[${i}]`;
        seen.add(id);
      }
    }
    return null;
  };
}

/** The idea itself: each answer of `Venture` the layout carries (the id and the user's id are left out). */
const VENTURE = {
  name: leaf(text),
  type: leaf(enumName),
  province: leaf(enumName),
  targetRevenueY1: leaf(whole),
  targetRevenueY3: leaf(whole),
  structure: leaf(text),
  structureSource: leaf(text),
  hireFirst: leaf((v) => typeof v === "boolean"),
  activityTags: stringList(1000),
  capitalPurchasePlanned: leaf((v) => typeof v === "boolean"),
  employmentStatus: leaf(enumName),
  stage: leaf(enumName),
  notes: leaf(text),
  goals: stringList(1000),
  roadId: nullable(text),
  roadChosenAt: nullable(moment),
  forkPicks: leaf((v) => isObject(v) && plainJson(v)),
  targetMonth: nullable(text),
  targetMonthSetAt: nullable(moment),
  lookingFor: nullable(text),
  lookingForSetAt: nullable(moment),
  notSaid: stringList(1000),
  occupationCode: nullable(text),
  occupationPickedAt: nullable(moment),
  landscapeArea: nullable(text),
  landscapeAreaSetAt: nullable(moment),
  economicRegion: nullable(text),
  economicRegionSetAt: nullable(moment),
  createdAt: leaf(moment),
};

/** The map's progress: its lists of steps and its answers, as plain JSON. */
const SCENARIO_STATE = {
  activeNodeIds: leaf(plainJson),
  completedNodeIds: leaf(plainJson),
  ghostedNodeIds: leaf(plainJson),
  activeBranches: leaf(plainJson),
};

const STEP_PROGRESS = {
  roadId: leaf(text),
  stepId: leaf(text),
  status: nullable(text),
  doneWhenIds: stringList(10_000),
  changes: jsonList(1000),
  createdAt: leaf(moment),
};

const FIGURE = {
  kind: leaf(text),
  periodStart: leaf(moment),
  periodEnd: leaf(moment),
  amountCents: leaf(cents),
  currency: leaf(text),
  sourceKind: leaf(text),
  sourceLabel: leaf(text),
  sourceRows: nullable(whole),
  taxYear: nullable(whole),
  formLine: nullable(text),
  roadId: nullable(text),
  roadStepId: nullable(text),
  costLineId: nullable(text),
  amountFrom: nullable(text),
  status: leaf(text),
  editedByPerson: leaf((v) => typeof v === "boolean"),
  proposedAt: leaf(moment),
  confirmedAt: nullable(moment),
  retractedAt: nullable(moment),
};

const WATCHED_BUSINESS = {
  nameAsTyped: leaf(text),
  url: nullable(text),
  note: nullable(text),
  adLinks: jsonList(1000),
  addedAt: leaf(moment),
};

/** A statement typed for this idea (its first sentence): the words, the day the person said it, and what it answers. */
const STATEMENT = {
  text: leaf(text),
  saidAt: leaf(moment),
  kind: nullable(text),
};

const CONTENT = shape({
  idea: shape({
    scenarioSeedKey: nullable(text),
    venture: shape(VENTURE),
    scenarioState: nullOr(shape(SCENARIO_STATE)),
    stepProgress: rows(STEP_PROGRESS, 10_000, (r) => `${r.roadId}\u0000${r.stepId}`),
    figures: rows(FIGURE, 100_000),
    watchedBusinesses: rows(WATCHED_BUSINESS, 10_000),
    statements: rows(STATEMENT, 1000),
  }),
  leftOut: shape({ links: leaf(count), expenseRecords: leaf(count), receipts: leaf(count), watchedBusinesses: leaf(count) }),
});

/** The names inside the layout, per table, so a test can prove no column of the data file went undecided. */
export const IDEA_FILE_FIELDS = Object.freeze({
  venture: Object.freeze(Object.keys(VENTURE)),
  scenarioState: Object.freeze(Object.keys(SCENARIO_STATE)),
  stepProgress: Object.freeze(Object.keys(STEP_PROGRESS)),
  figure: Object.freeze(Object.keys(FIGURE)),
  watchedBusiness: Object.freeze(Object.keys(WATCHED_BUSINESS)),
  statement: Object.freeze(Object.keys(STATEMENT)),
});

/**
 * Every column of those tables the layout does NOT carry, with why. A column is one or the other
 * (tests/idea-file.spec.ts): adding one to the data file fails that test until it is decided here.
 */
export const LEFT_OUT_COLUMNS = Object.freeze({
  Venture: Object.freeze({
    id: "The idea's own id on this computer. Opening makes a new one; the file carries only the map's own key.",
    userId: "The person on this computer. Opening ties the idea to the person who opens it.",
    scenarioSeedKey: "Carried, but at the top of the idea (`idea.scenarioSeedKey`), because it tells whether an idea is already here.",
    updatedAt: "When the row last changed. Opening sets it to the moment of opening; DotAmi doesn't pretend it was edited earlier.",
  }),
  ScenarioState: Object.freeze({
    id: "A row's own id on this computer; opening makes a new one.",
    ventureId: "Which idea it belongs to: it is inside that idea's block instead.",
    updatedAt: "When the row last changed; set when opened.",
  }),
  StepProgress: Object.freeze({
    id: "A row's own id on this computer; opening makes a new one.",
    ventureId: "Which idea it belongs to: it is inside that idea's block instead.",
    updatedAt: "When the row last changed; set when opened.",
  }),
  Figure: Object.freeze({
    id: "A row's own id on this computer; opening makes a new one.",
    ventureId: "Which idea it belongs to: it is inside that idea's block instead.",
  }),
  WatchedBusiness: Object.freeze({
    id: "A row's own id on this computer; opening makes a new one.",
    ventureId: "Which idea it belongs to: it is inside that idea's block instead.",
    updatedAt: "When the row last changed; set when opened.",
  }),
  PersonStatement: Object.freeze({
    id: "A row's own id on this computer; opening makes a new one (or ties the one Delete left behind back to the idea).",
    userId: "The person on this computer.",
    ventureId: "Which idea it was typed for: it is inside that idea's block instead.",
    createdAt: "When DotAmi wrote the row on this computer; set when opened (the person's own day is `saidAt`, which is kept).",
  }),
});

/**
 * Checks what an idea file may hold. Throws an IdeaFileError of kind "content-not-allowed" for anything
 * extra, missing, of the wrong kind, or twice.
 * @param {unknown} content
 * @returns {void}
 */
export function checkIdeaContent(content) {
  const problem = CONTENT(content, "content");
  if (problem) throw notAllowed(problem);
}

// ---------------------------------------------------------------------------------------------------
// The wrapper
// ---------------------------------------------------------------------------------------------------

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** scrypt, sized as the header says (a header that asks for anything else is refused). */
function deriveKey(passphrase, salt) {
  return scryptSync(passphrase, salt, 32, { ...SCRYPT, maxmem: SCRYPT_MAXMEM });
}

/**
 * The bytes of an idea file for `content`, locked with `passphrase`. This is the wrapper alone: it does NOT
 * check `content` (writeIdeaFile does, and so does the reader), so a test can make a whole, unlockable
 * file that holds something it shouldn't and see the reader refuse it.
 * @param {unknown} content
 * @param {{ passphrase?: string, appVersion: string, now?: () => number, catalogs?: string }} options
 * @returns {Buffer}
 */
export function sealIdeaFile(content, { passphrase = "", appVersion, now = Date.now, catalogs = CATALOGS_VERSION } = /** @type {any} */ ({})) {
  if (passphrase === "") throw new IdeaFileError("needs-passphrase", "Every idea file needs a passphrase. No file was saved.");
  const part = Buffer.from(JSON.stringify(content), "utf8");
  const header = {
    layout: IDEA_FILE_LAYOUT,
    kind: "idea",
    appVersion,
    createdAt: new Date(now()).toISOString(),
    catalogs,
    parts: [{ path: PART_NAME, bytes: part.length, sha256: sha256(part) }],
    encryption: {
      cipher: "aes-256-gcm",
      kdf: "scrypt",
      ...SCRYPT,
      salt: randomBytes(SALT_BYTES).toString("base64"),
      iv: randomBytes(IV_BYTES).toString("base64"),
    },
  };
  const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
  const cipher = createCipheriv("aes-256-gcm", deriveKey(passphrase, Buffer.from(header.encryption.salt, "base64")), Buffer.from(header.encryption.iv, "base64"), {
    authTagLength: TAG_BYTES,
  });
  cipher.setAAD(headerBytes);
  const locked = Buffer.concat([cipher.update(part), cipher.final()]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(headerBytes.length);
  return Buffer.concat([MAGIC, length, headerBytes, locked, cipher.getAuthTag()]);
}

/**
 * Saves an idea to `outFile`, locked with `passphrase` (an empty one is refused, with nothing written), after
 * checking `content` holds only what an idea file may. Written beside the real name and renamed at the end,
 * so a crash or a full disk never leaves a half-written file that looks finished; an older file of that name
 * is replaced whole. The file's name and place are never recorded anywhere.
 * @param {string} outFile
 * @param {unknown} content
 * @param {{ passphrase?: string, appVersion: string, now?: () => number, catalogs?: string }} options
 * @returns {{ bytes: number }}
 * @throws {IdeaFileError}
 */
export function writeIdeaFile(outFile, content, options) {
  if (!options || options.passphrase === undefined || options.passphrase === "") {
    throw new IdeaFileError("needs-passphrase", "Every idea file needs a passphrase. No file was saved.");
  }
  checkIdeaContent(content);
  const bytes = sealIdeaFile(content, options);
  const partial = `${outFile}.partial`;
  let fd = null;
  try {
    fd = openSync(partial, "w");
    let done = 0;
    while (done < bytes.length) done += writeSync(fd, bytes, done, bytes.length - done);
    closeSync(fd);
    fd = null;
    renameSync(partial, outFile);
    return { bytes: bytes.length };
  } catch (error) {
    if (fd !== null) closeSync(fd);
    rmSync(partial, { force: true });
    throw error;
  }
}

/**
 * The header's lock: exactly the settings writeIdeaFile uses, so a hostile file can't pick its own cost.
 * An unlocked file is not an idea file.
 */
function isLock(e) {
  if (!isObject(e)) return false;
  const keys = Object.keys(e).sort().join(",");
  if (keys !== "N,cipher,iv,kdf,p,r,salt") return false;
  if (e.cipher !== "aes-256-gcm" || e.kdf !== "scrypt" || e.N !== SCRYPT.N || e.r !== SCRYPT.r || e.p !== SCRYPT.p) return false;
  return (
    typeof e.salt === "string" && Buffer.from(e.salt, "base64").length === SALT_BYTES && typeof e.iv === "string" && Buffer.from(e.iv, "base64").length === IV_BYTES
  );
}

/** A layout-1 header: exactly the properties writeIdeaFile gives it, one part, always locked. */
function isLayout1Header(h) {
  const problem = shape({
    layout: leaf((v) => v === 1),
    kind: leaf((v) => v === "idea"),
    appVersion: leaf((v) => typeof v === "string" && v.length > 0 && v.length <= 64),
    createdAt: leaf(moment),
    catalogs: leaf((v) => typeof v === "string" && /^[A-Za-z0-9._-]{1,32}$/.test(v)),
    parts: (v, at) => {
      if (!Array.isArray(v) || v.length !== 1) return at;
      return shape({
        path: leaf((p) => p === PART_NAME),
        bytes: leaf((n) => count(n) && n <= MAX_FILE_BYTES),
        sha256: leaf((s) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s)),
      })(v[0], `${at}[0]`);
    },
    encryption: leaf(isLock),
  })(h, "header");
  return problem === null;
}

/**
 * Opens an idea file and checks all of it: the first line, the header, the lock, the passphrase, the
 * size and fingerprint of the part, the tag, and every field of what is inside. Changes nothing. Whatever
 * is wrong, it throws an IdeaFileError and nothing has been touched.
 * @param {string} file
 * @param {{ passphrase?: string }} [options]
 * @returns {{ header: any, content: any }}
 * @throws {IdeaFileError}
 */
export function readIdeaFile(file, { passphrase = "" } = {}) {
  const fd = openSync(file, "r");
  let bytes;
  try {
    const size = fstatSync(fd).size;
    if (size < FIXED_BYTES + TAG_BYTES || size > MAX_FILE_BYTES + MAX_HEADER_BYTES) throw notAnIdeaFile();
    bytes = readFileSync(fd);
  } finally {
    closeSync(fd);
  }
  if (bytes.length < FIXED_BYTES || !bytes.subarray(0, MAGIC.length).equals(MAGIC)) throw notAnIdeaFile();
  const headerLength = bytes.readUInt32BE(MAGIC.length);
  if (headerLength > MAX_HEADER_BYTES || FIXED_BYTES + headerLength > bytes.length) throw notAnIdeaFile();
  const headerBytes = bytes.subarray(FIXED_BYTES, FIXED_BYTES + headerLength);
  let header;
  try {
    header = JSON.parse(headerBytes.toString("utf8"));
  } catch {
    throw notAnIdeaFile();
  }
  if (!isObject(header)) throw notAnIdeaFile();
  // A newer layout is refused before anything else is asked of the person: no passphrase can help.
  if (Number.isSafeInteger(header.layout) && header.layout > IDEA_FILE_LAYOUT) throw newerLayout();
  if (!isLayout1Header(header)) throw notAnIdeaFile();
  if (passphrase === "") throw needsPassphrase();

  const part = header.parts[0];
  const payloadStart = FIXED_BYTES + headerLength;
  // Cut short, or something added: either way the sizes the header gives can't be trusted.
  if (bytes.length !== payloadStart + part.bytes + TAG_BYTES) throw damaged();

  let plain;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveKey(passphrase, Buffer.from(header.encryption.salt, "base64")),
      Buffer.from(header.encryption.iv, "base64"),
      { authTagLength: TAG_BYTES },
    );
    decipher.setAAD(headerBytes);
    decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
    plain = Buffer.concat([decipher.update(bytes.subarray(payloadStart, payloadStart + part.bytes)), decipher.final()]);
  } catch {
    throw cannotDecrypt();
  }
  // The tag held, so a fingerprint that doesn't match means the writer was wrong, not the disk.
  if (plain.length !== part.bytes || sha256(plain) !== part.sha256) throw damaged();

  let content;
  try {
    content = JSON.parse(plain.toString("utf8"));
  } catch {
    throw notAllowed("content");
  }
  checkIdeaContent(content);
  return { header, content };
}
