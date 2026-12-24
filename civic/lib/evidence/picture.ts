"use client";

import { SAMPLE, likeness } from "./likeness";

/** Drawing on a canvas, all of it in this browser. */
function canvas(width: number, height: number) {
  const made = document.createElement("canvas");
  [made.width, made.height] = [width, height];
  const pen = made.getContext("2d", { willReadFrequently: true });
  if (!pen) throw new Error("no canvas");
  return { made, pen };
}

const toBlob = (from: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) => from.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("the picture couldn't be saved"))), type, 0.92));

/** Null when this browser can't open the picture, or it is too plain to compare. */
export async function pictureLikeness(file: Blob): Promise<string | null> {
  if (!file.type.startsWith("image/")) return null;
  try {
    const picture = await createImageBitmap(file);
    const { pen } = canvas(SAMPLE.width, SAMPLE.height);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, 0, 0, SAMPLE.width, SAMPLE.height);
    picture.close();
    return likeness(pen.getImageData(0, 0, SAMPLE.width, SAMPLE.height).data);
  } catch {
    return null;
  }
}

/** The frame on screen now, at the video's full size, with nothing lost to compression. */
export async function stillFrom(video: HTMLVideoElement): Promise<Blob> {
  const { made, pen } = canvas(video.videoWidth, video.videoHeight);
  pen.drawImage(video, 0, 0);
  return toBlob(made, "image/png");
}

export interface Cover {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Long side of a covered copy. Enough to read, and small enough for every browser's canvas. */
const LONGEST = 3000;

/**
 * A copy with solid blocks over what was marked. Solid, because a blur can sometimes be undone. It is
 * drawn afresh, so the camera's date and place don't come along. Covers are fractions of the picture.
 */
export async function coveredCopy(file: Blob, covers: Cover[]): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const { made, pen } = canvas(Math.round(picture.width * scale), Math.round(picture.height * scale));
  pen.drawImage(picture, 0, 0, made.width, made.height);
  picture.close();
  pen.fillStyle = "#000";
  // Out to whole pixels: a part-covered pixel at the edge would let some of the picture through.
  for (const c of covers) {
    const [left, top] = [Math.floor(c.x * made.width), Math.floor(c.y * made.height)];
    pen.fillRect(left, top, Math.ceil((c.x + c.width) * made.width) - left, Math.ceil((c.y + c.height) * made.height) - top);
  }
  return toBlob(made, "image/jpeg");
}

/** Hands a file to the person as a download. */
export function giveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Not at once: Safari starts reading after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
