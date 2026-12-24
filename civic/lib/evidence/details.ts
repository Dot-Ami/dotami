import exifr from "exifr";

/**
 * What a photo or video says about itself: when, where and with what it was made. Read on this
 * computer from the file's own bytes. Anyone can change these details, so they are something to
 * ask about, never proof.
 */
export interface FileDetails {
  /** False when this tool can't read the details inside this kind of file, which isn't the same as there being none. */
  readable: boolean;
  /** As the camera wrote it, on the camera's own clock: "2026-07-01T14:00:00". */
  taken: string | null;
  /** The camera's distance from UTC, "-06:00", when it wrote one. */
  offset: string | null;
  camera: string | null;
  software: string | null;
  place: { lat: number; lon: number } | null;
  /** The file itself says a computer made the picture. */
  saysAi: boolean;
  /** It carries signed "Content Credentials" that a checker can open. */
  credentials: boolean;
}

const NONE: FileDetails = { readable: false, taken: null, offset: null, camera: null, software: null, place: null, saysAi: false, credentials: false };

/**
 * One short line. Whoever sent the file chose these words, so line breaks and invisible characters go:
 * they could make a camera's name read like a paragraph of ours.
 */
const text = (value: unknown): string | null => {
  const clean = typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 100) : "";
  return clean || null;
};

/** "2026:07:01 14:00:00" → "2026-07-01T14:00:00". Cameras with no clock set write zeros. */
export function cameraTime(raw: unknown): string | null {
  const m = /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(text(raw) ?? "");
  if (!m || m[1] === "0000" || m[2] === "00" || m[3] === "00") return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}`;
}

/** "-0600", "-06:00", "14:00:00-06:00" and "Z" → "-06:00" and "+00:00". */
export function cameraOffset(raw: unknown): string | null {
  const value = text(raw) ?? "";
  if (value.endsWith("Z")) return "+00:00";
  const m = /(?:^|:\d\d(?:\.\d+)?)([+-])(\d\d):?(\d\d)$/.exec(value); // Alone, or at the end of a time.
  return m ? `${m[1]}${m[2]}:${m[3]}` : null;
}

/** A real spot on the globe. A camera with no fix often writes 0, 0, which is open sea. */
export function realPlace(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
  if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return { lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 };
}

/** "53,32.028N" → 53.5338, the way XMP writes one half of a place. */
function xmpDegrees(raw: unknown): number | null {
  const m = /^(\d{1,3}),(\d{1,2}(?:\.\d+)?)(?:,(\d{1,2}(?:\.\d+)?))?([NSEW])$/.exec(text(raw) ?? "");
  return m && (m[4] === "S" || m[4] === "W" ? -1 : 1) * (Number(m[1]) + Number(m[2]) / 60 + Number(m[3] ?? 0) / 3600);
}

const latin = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

/** "Canon" and "Canon EOS R5" → "Canon EOS R5"; "Google" and "Pixel 9" → "Google Pixel 9". */
function cameraName(rawMake: unknown, rawModel: unknown): string | null {
  const [make, model] = [text(rawMake), text(rawModel)];
  return make && model && !model.toLowerCase().startsWith(make.toLowerCase()) ? `${make} ${model}` : (model ?? make);
}

interface Box {
  type: string;
  start: number;
  end: number;
}

/** The boxes side by side in one stretch of an MP4, MOV or HEIC. Stops at the first that makes no sense. */
function boxes(view: DataView, from: number, to: number): Box[] {
  const found: Box[] = [];
  for (let at = from; at + 8 <= to && found.length < 10_000; ) {
    let size = view.getUint32(at);
    let head = 8;
    if (size === 1 && at + 16 <= to) {
      size = Number(view.getBigUint64(at + 8));
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head || at + size > to) break;
    found.push({ type: latin(new Uint8Array(view.buffer, view.byteOffset + at + 4, 4)), start: at + head, end: at + size });
    at += size;
  }
  return found;
}

/**
 * The camera's details inside a HEIC photo. Its index lists each part of the file ("iinf"), and where
 * each part is ("iloc"), as a base address plus a distance. An empty answer means the index lists none.
 */
function heicDetails(view: DataView): ArrayBuffer | null {
  const meta = boxes(view, 0, view.byteLength).find((b) => b.type === "meta");
  const inside = meta ? boxes(view, meta.start + 4, meta.end) : [];
  const list = inside.find((b) => b.type === "iinf");
  const places = inside.find((b) => b.type === "iloc");
  if (!list || !places) return null;
  const number = (at: number, bytes: number) => (bytes === 8 ? Number(view.getBigUint64(at)) : bytes === 4 ? view.getUint32(at) : bytes === 2 ? view.getUint16(at) : 0);

  const parts = boxes(view, list.start + (view.getUint8(list.start) === 0 ? 6 : 8), list.end);
  const wide = (b: Box) => (view.getUint8(b.start) === 3 ? 4 : 2); // An id is two bytes, or four in version 3.
  const details = parts.find((b) => b.type === "infe" && view.getUint32(b.start + 4 + wide(b) + 2) === 0x45786966 /* "Exif" */);
  if (!details) return new ArrayBuffer(0);
  const wanted = number(details.start + 4, wide(details));

  const version = view.getUint8(places.start);
  const [a, b] = [view.getUint8(places.start + 4), view.getUint8(places.start + 5)];
  const size = { offset: a >> 4, length: a & 15, base: b >> 4, index: version === 0 ? 0 : b & 15 };
  const idBytes = version === 2 ? 4 : 2;
  let at = places.start + 6;
  const count = number(at, idBytes);
  at += idBytes;
  for (let i = 0; i < count; i++) {
    const id = number(at, idBytes);
    at += idBytes;
    const inFile = version === 0 || (number(at, 2) & 15) === 0; // Anything else counts from another box.
    at += (version === 0 ? 0 : 2) + 2;
    const base = number(at, size.base);
    at += size.base;
    const pieces = number(at, 2);
    at += 2;
    if (id === wanted) {
      if (!inFile || pieces !== 1) return null;
      const start = base + number(at + size.index, size.offset);
      const end = start + number(at + size.index + size.offset, size.length);
      // The block opens with how far in its own contents begin.
      return view.buffer.slice(start + 4 + view.getUint32(start), end) as ArrayBuffer;
    }
    at += pieces * (size.index + size.offset + size.length);
  }
  return null;
}

/** The only tags read. A file can list thousands that all point at the same million numbers, and reading them all stops the tab. */
const TAGS = ["DateTimeOriginal", "CreateDate", "ModifyDate", "OffsetTime", "OffsetTimeOriginal", "OffsetTimeDigitized", "Make", "Model", "Software", "GPSLatitude", "GPSLatitudeRef", "GPSLongitude", "GPSLongitudeRef"];

async function photo(file: Blob): Promise<FileDetails> {
  const buffer = await file.arrayBuffer();
  const whole = latin(new Uint8Array(buffer));
  const marks = {
    // The IPTC code a generator writes for a picture made by a model. A composite with real photos uses a longer one that contains it.
    saysAi: /trainedAlgorithmicMedia/i.test(whole),
    credentials: whole.includes("c2pa") && whole.includes("jumb"),
  };
  try {
    // Phones save HEIC. exifr misses the details in some of them, so the block is found here and handed over.
    const block = whole.slice(4, 8) === "ftyp" ? heicDetails(new DataView(buffer)) : buffer;
    if (!block) return { ...NONE, ...marks };
    if (block.byteLength === 0) return { ...NONE, readable: true, ...marks };
    // Values are kept as written: turning them into dates here would shift them into this computer's time zone.
    type Tags = Record<string, unknown> | undefined;
    const tags = (await exifr.parse(block, { tiff: true, exif: true, gps: true, reviveValues: false, pick: TAGS })) as Tags;
    // The second place programs write them, as text: ':Make="Canon"' or ':Make>Canon<'. exifr reads it too, but takes most
    // of a minute over a small file built to be slow, and lets it overwrite the camera's own.
    const xmp = (name: string) => (block === buffer ? new RegExp(`:${name}(?:="|>)([^"<]{1,100})`).exec(whole)?.[1] : undefined);
    // exifr reports trouble in "errors" instead of throwing. Nothing read, with an error, isn't "no details".
    const xmpDate = [xmp("DateTimeOriginal"), xmp("DateCreated"), xmp("CreateDate")].find((d) => cameraTime(d));
    const xmpPlace = realPlace(xmpDegrees(xmp("GPSLatitude")), xmpDegrees(xmp("GPSLongitude")));
    if (tags?.errors && Object.keys(tags).length === 1 && !xmpDate && !xmpPlace) return { ...NONE, ...marks };

    const shot = cameraTime(tags?.DateTimeOriginal);
    const taken = shot ?? cameraTime(tags?.CreateDate);
    // OffsetTime belongs to the last change, which may have been made on a computer in another time zone.
    const unchanged = taken !== null && cameraTime(tags?.ModifyDate) === taken;
    const offset = cameraOffset(shot ? tags?.OffsetTimeOriginal : tags?.OffsetTimeDigitized) ?? (unchanged ? cameraOffset(tags?.OffsetTime) : null);
    return {
      readable: true,
      taken: taken ?? cameraTime(xmpDate),
      offset: taken ? offset : cameraOffset(xmpDate),
      camera: cameraName(tags?.Make ?? xmp("Make"), tags?.Model ?? xmp("Model")),
      software: text(tags?.Software) ?? text(xmp("CreatorTool")),
      place: realPlace(tags?.latitude, tags?.longitude) ?? xmpPlace,
      ...marks,
    };
  } catch {
    return { ...NONE, ...marks }; // A kind of picture the reader doesn't know, such as GIF or WebP.
  }
}

/** Seconds from 1904, where MP4 and MOV start counting, to 1970. */
const MP4_EPOCH = 2_082_844_800;
/** The index of a long video is a few megabytes. Anything bigger isn't one. */
const MAX_INDEX = 64 * 1024 * 1024;

/**
 * What a video keeps outside its pictures and sound, found without loading those: the "moov" box, with
 * the dates and the place, and the text of any "uuid" boxes, where editors and AI tools sign their work.
 */
async function movieIndex(file: Blob): Promise<{ moov: DataView | null; signed: string }> {
  let moov: DataView | null = null;
  let signed = "";
  // An ordinary video has a handful of boxes, and one saved in pieces has its index near the front. Each is a slow read, so a file of a million is left.
  for (let at = 0, seen = 0; at + 8 <= file.size && seen < 1000; seen++) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer());
    let size = head.getUint32(0);
    if (size === 1 && head.byteLength === 16) size = Number(head.getBigUint64(8));
    else if (size === 0) size = file.size - at;
    if (size < 8) break;
    const type = head.getUint32(4);
    if (size <= MAX_INDEX && type === 0x6d6f6f76 /* "moov" */) moov ??= new DataView(await file.slice(at, at + size).arrayBuffer());
    if (size <= MAX_INDEX && type === 0x75756964 /* "uuid" */) signed += latin(new Uint8Array(await file.slice(at, at + size).arrayBuffer()));
    at += size;
  }
  return { moov, signed };
}

/** The named notes in a video's index: "com.apple.quicktime.make", or a short code such as "©swr". */
function movieNotes(index: DataView, inside: Box[]): Map<string, string> {
  const notes = new Map<string, string>();
  const words = (from: number, to: number) => new TextDecoder().decode(new Uint8Array(index.buffer, index.byteOffset + from, Math.max(0, to - from)));
  const user = inside.filter((b) => b.type === "udta").flatMap((b) => boxes(index, b.start, b.end));
  // Straight in the user data, a note is its length and language, two bytes each, then the words.
  for (const b of user) if (b.type.startsWith("©") && b.end - b.start > 4) notes.set(b.type, words(b.start + 4, b.end));
  for (const meta of [...inside, ...user].filter((b) => b.type === "meta")) {
    // MP4 puts four bytes in front of what's inside. MOV doesn't.
    const plain = boxes(index, meta.start, meta.end);
    const parts = plain[0]?.type === "hdlr" ? plain : boxes(index, meta.start + 4, meta.end);
    const keys = parts.find((b) => b.type === "keys");
    const names = keys ? boxes(index, keys.start + 8, keys.end).map((b) => words(b.start, b.end)) : [];
    const list = parts.find((b) => b.type === "ilst");
    for (const b of list ? boxes(index, list.start, list.end) : []) {
      const data = boxes(index, b.start, b.end).find((d) => d.type === "data");
      // With a list of names, an entry's type is its number in that list, from 1.
      const name = names.length > 0 ? names[index.getUint32(b.start - 4) - 1] : b.type;
      if (data && name) notes.set(name, words(data.start + 8, data.end));
    }
  }
  return notes;
}

/** The place in a "loci" box, which some phones and programs write in place of Apple's note. */
function loci(index: DataView, inside: Box[]): { lat: number; lon: number } | null {
  const box = inside.filter((b) => b.type === "udta").flatMap((b) => boxes(index, b.start, b.end)).find((b) => b.type === "loci");
  if (!box) return null;
  let at = box.start + 6; // Past the version and language, to a name that ends in a zero.
  while (at < box.end && index.getUint8(at) !== 0) at++;
  at += 2; // That zero, and what kind of place it is.
  if (at + 8 > box.end) return null;
  return realPlace(index.getInt32(at + 4) / 65_536, index.getInt32(at) / 65_536);
}

async function video(file: Blob): Promise<FileDetails> {
  const { moov: index, signed } = await movieIndex(file);
  const marks = { saysAi: /trainedAlgorithmicMedia/i.test(signed), credentials: signed.includes("c2pa") };
  if (!index) return { ...NONE, ...marks };
  const inside = boxes(index, index.getUint32(0) === 1 ? 16 : 8, index.byteLength);
  const header = inside.find((b) => b.type === "mvhd");
  let taken: string | null = null;
  if (header && header.end - header.start >= 12) {
    const seconds = index.getUint8(header.start) === 1 ? Number(index.getBigUint64(header.start + 4)) : index.getUint32(header.start + 4);
    const when = new Date((seconds - MP4_EPOCH) * 1000);
    // Zero means "not set", and a file converted by a program often carries it.
    if (seconds > MP4_EPOCH && !Number.isNaN(when.getTime())) taken = when.toISOString().slice(0, 19);
  }
  let offset: string | null = taken ? "+00:00" : null;
  // Phones write the place as "+53.5338-113.5065/", and Apple the local time too, in the user-data boxes.
  const raw = inside.filter((b) => b.type === "udta" || b.type === "meta").map((b) => latin(new Uint8Array(index.buffer, index.byteOffset + b.start, b.end - b.start))).join("\n");
  const where = /([+-]\d{1,2}\.\d+)([+-]\d{1,3}\.\d+)(?:[+-]\d+(?:\.\d+)?)?(?:CRS[\w-]+)?\//.exec(raw);
  const local = /(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)([+-]\d\d:?\d\d)/.exec(raw);
  if (local) [taken, offset] = [cameraTime(local[1]), cameraOffset(local[2])];
  const notes = movieNotes(index, inside);
  const note = (...names: string[]) => names.map((n) => notes.get(n)).find((v) => text(v));
  const creator = /CreatorTool(?:>|=")([^<"]+)/.exec(signed + raw)?.[1];
  return {
    readable: true,
    taken,
    offset,
    camera: cameraName(note("com.apple.quicktime.make", "©mak"), note("com.apple.quicktime.model", "©mod")),
    software: text(creator) ?? text(note("com.apple.quicktime.software", "©swr", "©too")),
    place: (where ? realPlace(Number(where[1]), Number(where[2])) : null) ?? loci(index, inside),
    saysAi: marks.saysAi || /trainedAlgorithmicMedia/i.test(raw),
    credentials: marks.credentials || raw.includes("c2pa"),
  };
}

export async function readDetails(file: Blob): Promise<FileDetails> {
  try {
    return file.type.startsWith("video/") ? await video(file) : await photo(file);
  } catch {
    return NONE; // A damaged file is still worth keeping, and the screen says its details couldn't be read.
  }
}

/** A file's fingerprint: change one byte and it is a different one. */
export async function sha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
