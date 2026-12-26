"use client";

import { useEffect, useState } from "react";

import { getFile, type EvidenceItem } from "@/lib/evidence/store";

/** Small copies of photos and videos, made once a visit. The kept file is never touched. */
const made = new Map<string, Promise<string | null>>();
const WIDE = 480;

async function shrink(item: EvidenceItem): Promise<string | null> {
  const file = await getFile(item.id);
  if (!file) return null;
  const canvas = document.createElement("canvas");
  const draw = (what: CanvasImageSource, width: number, height: number) => {
    const scale = Math.min(1, WIDE / width);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d")!.drawImage(what, 0, 0, canvas.width, canvas.height);
  };
  if (item.type.startsWith("image/")) {
    const picture = await createImageBitmap(file);
    draw(picture, picture.width, picture.height);
    picture.close();
  } else {
    const url = URL.createObjectURL(file);
    try {
      const film = document.createElement("video");
      film.muted = true;
      film.preload = "auto";
      film.src = url;
      await new Promise((ready, no) => {
        setTimeout(no, 6000); // A kind of video this browser can't read may never answer.
        film.onerror = no;
        film.onloadeddata = () => {
          film.onseeked = ready;
          film.currentTime = Math.min(1, (film.duration || 0) / 2);
        };
      });
      draw(film, film.videoWidth, film.videoHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const small = await new Promise<Blob | null>((ready) => canvas.toBlob(ready, "image/jpeg", 0.8));
  return small && URL.createObjectURL(small);
}

/** The address of a small copy, or null while it is being made or when this browser can't show the file. */
export function useThumb(item: EvidenceItem | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!item) return setUrl(null);
    let gone = false;
    const making = made.get(item.id) ?? shrink(item).catch(() => null);
    made.set(item.id, making);
    void making.then((found) => !gone && setUrl(found));
    return () => {
      gone = true;
    };
  }, [item]);
  return url;
}

export function Thumb({ item, alt, className }: { item: EvidenceItem; alt: string; className?: string }) {
  const url = useThumb(item);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a picture from this browser's memory, which the image optimiser can't reach
  return <img src={url} alt={alt} className={className} />;
}
