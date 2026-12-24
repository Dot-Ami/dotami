"use client";

import { useId, useState } from "react";

import type { FileDetails } from "@/lib/evidence/details";
import { momentOf, nearAlberta, offsetLabel, readPlace, sunAt, sunSentence } from "@/lib/evidence/sun";

/** Does the light in the picture fit the time and place it is said to be from? */
export function SunCheck({ details, said }: { details: FileDetails | null; said: { when: string; where: string } }) {
  const fromFile = { clock: details?.taken?.slice(0, 16) ?? "", place: details?.place ? `${details.place.lat}, ${details.place.lon}` : "" };
  // What the person types here wins. Until then, what the file says, then what they were told.
  const [typed, setTyped] = useState<{ clock?: string; place?: string }>({});
  const clock = typed.clock ?? (fromFile.clock || said.when);
  const place = typed.place ?? (fromFile.place || (readPlace(said.where) ? said.where : ""));

  // The camera's own offset belongs to the camera's own time, not to one typed over it.
  const offset = clock && clock === fromFile.clock ? (details?.offset ?? null) : null;
  const moment = momentOf(clock, offset);
  const spot = readPlace(place);
  const unread = place !== "" && !spot;
  const help = useId();
  const [halfDate, setHalfDate] = useState(false);

  return (
    <details className="text-sm">
      <summary className="cursor-pointer">Check the shadows against the sun</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label>
          Date and time
          <input
            type="datetime-local"
            value={clock}
            onChange={(e) => {
              if (!e.target.validity.badInput) setHalfDate(false);
              setTyped({ ...typed, clock: e.target.value });
            }}
            onBlur={(e) => setHalfDate(e.target.validity.badInput)}
            aria-describedby={help}
            className="mt-1 block w-full rounded border border-line bg-paper p-2"
          />
        </label>
        <label>
          Place, as two numbers from a map
          <input value={place} onChange={(e) => setTyped({ ...typed, place: e.target.value })} aria-invalid={unread} aria-describedby={help} placeholder="53.5338, -113.5065" className="mt-1 block w-full rounded border border-line bg-paper p-2" />
        </label>
      </div>
      {/* Always on the page, so a screen reader hears it change. */}
      <div role="status" id={help} className="mt-2 space-y-1">
        {halfDate && <p className="text-warn">Add a time too. The sun moves through the day.</p>}
        {unread && <p className="text-warn">That isn&rsquo;t a latitude and longitude. In most map apps, press and hold a spot, or right-click it, to copy them.</p>}
        {moment && spot && (
          <>
            <p className="font-semibold">{sunSentence(sunAt(moment.when, spot.lat, spot.lon))}</p>
            <p className="text-muted">
              The time was read as {offsetLabel(moment.minutes)}
              {offset === null ? ", Alberta’s clock that day" : offset === "+00:00" ? ", which is how the file gives it" : ", which the camera wrote down"}.
              {offset === null && !nearAlberta(spot) && " This place is outside Alberta, so its clocks may show another time."} If the picture doesn&rsquo;t fit, the time{offset === null || offset === "+00:00" ? ", the place or the time zone" : " or the place"} is wrong. If it does, many other times and places would fit too.
            </p>
          </>
        )}
      </div>
    </details>
  );
}
