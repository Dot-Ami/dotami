/**
 * Tells whether two pictures are copies of one another, even after a resize or a re-save. It
 * compares light and dark across the whole frame. It knows nothing about what is in the picture and
 * can't tell who is in it. Two pictures framed alike can pass as one, so the screen asks the person
 * to compare them.
 */
const WIDE = 9;
const HIGH = 8;
/** What the caller draws the picture at before calling: a whole number of cells each way. */
export const SAMPLE = { width: WIDE * 8, height: HIGH * 8 };

/** 64 yes-or-no answers to "is this cell brighter than the next?", as 16 hex digits. Null for a picture too plain to compare. */
export function likeness(rgba: Uint8ClampedArray | Uint8Array): string | null {
  if (rgba.length !== SAMPLE.width * SAMPLE.height * 4) return null;
  const cells = Array.from({ length: WIDE * HIGH }, () => 0);
  for (let y = 0; y < SAMPLE.height; y++)
    for (let x = 0; x < SAMPLE.width; x++) {
      const i = (y * SAMPLE.width + x) * 4;
      cells[Math.floor(y / 8) * WIDE + Math.floor(x / 8)] += (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) / 64;
    }
  // A blank wall or a black frame has only noise to compare, and would match every other one.
  if (Math.max(...cells) - Math.min(...cells) < 16) return null;
  let bits = "";
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE - 1; x++) bits += cells[y * WIDE + x] > cells[y * WIDE + x + 1] + 1 ? "1" : "0";
  return bits.match(/.{4}/g)!.map((b) => parseInt(b, 2).toString(16)).join("");
}

const ones = (n: number) => n.toString(2).replaceAll("0", "").length;

/**
 * Up to 8 of the 64 answers may differ: saving as a small JPEG flips a few. A letter, a night shot or an
 * open field answers "no" almost everywhere, so any two of them would agree. Those need enough "yes"
 * answers to go on, and most of them shared.
 */
export function samePicture(a: string | null, b: string | null): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let [apart, inA, inB] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    const [x, y] = [parseInt(a[i], 16), parseInt(b[i], 16)];
    apart += ones(x ^ y);
    inA += ones(x);
    inB += ones(y);
  }
  const fewest = Math.min(inA, inB);
  return fewest >= 8 && apart <= Math.min(8, fewest / 4);
}
