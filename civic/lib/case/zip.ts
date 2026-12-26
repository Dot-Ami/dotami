/**
 * A plain zip, written and read here so no outside code touches the person's files. Nothing in it is
 * squeezed: photos and videos don't shrink, and a file that is only wrapped comes back byte for byte.
 * Any computer can open it.
 */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crcStep(crc: number, bytes: Uint8Array): number {
  let c = crc;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return c;
}
/** Read a piece at a time, so a long video doesn't have to fit in memory. */
const PIECE = 8_000_000;
async function crcOf(blob: Blob): Promise<number> {
  let c = 0xffffffff;
  for (let at = 0; at < blob.size; at += PIECE) c = crcStep(c, new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer()));
  return (c ^ 0xffffffff) >>> 0;
}

/** The plain zip format counts in 32 bits. */
export const LARGEST_ZIP = 4_000_000_000;

function dosTime(at: Date): [number, number] {
  const year = Math.min(2107, Math.max(1980, at.getFullYear()));
  return [(at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1), ((year - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()];
}
function fields(size: number, write: (put16: (v: number) => void, put32: (v: number) => void) => void): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  let at = 0;
  write(
    (v) => void (view.setUint16(at, v, true), (at += 2)),
    (v) => void (view.setUint32(at, v >>> 0, true), (at += 4)),
  );
  return bytes;
}

export interface Entry {
  name: string;
  data: Blob;
}

export async function makeZip(entries: Entry[], at: Date): Promise<Blob> {
  if (entries.length > 5000 || entries.reduce((n, e) => n + e.data.size + 500, 0) > LARGEST_ZIP) throw new Error("too large");
  const [time, date] = dosTime(at);
  const parts: BlobPart[] = [];
  const list: BlobPart[] = [];
  let [offset, listed] = [0, 0];
  for (const { name, data } of entries) {
    const label = new TextEncoder().encode(name);
    const crc = await crcOf(data);
    const common = (p16: (v: number) => void, p32: (v: number) => void) => {
      p16(20); // the version needed to open it
      p16(0x0800); // names are UTF-8
      p16(0); // stored, not squeezed
      p16(time);
      p16(date);
      p32(crc);
      p32(data.size);
      p32(data.size);
      p16(label.length);
      p16(0);
    };
    const head = fields(30, (p16, p32) => (p32(0x04034b50), common(p16, p32)));
    const line = fields(46, (p16, p32) => (p32(0x02014b50), p16(20), common(p16, p32), p16(0), p16(0), p16(0), p32(0), p32(offset)));
    parts.push(head, label, data);
    list.push(line, label);
    offset += head.length + label.length + data.size;
    listed += line.length + label.length;
  }
  const end = fields(22, (p16, p32) => (p32(0x06054b50), p16(0), p16(0), p16(entries.length), p16(entries.length), p32(listed), p32(offset), p16(0)));
  return new Blob([...parts, ...list, end], { type: "application/zip" });
}

/** Reads a zip this app made. Null when it isn't one, or was squeezed or cut short. Each file is checked against its sum before it is handed over. */
export async function readZip(zip: Blob): Promise<Map<string, () => Promise<Blob | null>> | null> {
  const tail = new DataView(await zip.slice(Math.max(0, zip.size - 22)).arrayBuffer());
  if (tail.byteLength < 22 || tail.getUint32(0, true) !== 0x06054b50) return null;
  const [count, size, start] = [tail.getUint16(10, true), tail.getUint32(12, true), tail.getUint32(16, true)];
  if (count > 5000 || start + size + 22 !== zip.size) return null;
  const list = new DataView(await zip.slice(start, start + size).arrayBuffer());
  const found = new Map<string, () => Promise<Blob | null>>();
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== 0x02014b50) return null;
    const [method, crc, packed, whole, label, extra, comment, offset] = [list.getUint16(at + 10, true), list.getUint32(at + 16, true), list.getUint32(at + 20, true), list.getUint32(at + 24, true), list.getUint16(at + 28, true), list.getUint16(at + 30, true), list.getUint16(at + 32, true), list.getUint32(at + 42, true)];
    if (method !== 0 || packed !== whole || at + 46 + label > list.byteLength) return null;
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, label));
    found.set(name, async () => {
      const head = new DataView(await zip.slice(offset, offset + 30).arrayBuffer());
      if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) return null;
      const from = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const data = zip.slice(from, from + whole);
      return data.size === whole && from + whole <= start && (await crcOf(data)) === crc ? data : null;
    });
    at += 46 + label + extra + comment;
  }
  return found;
}
