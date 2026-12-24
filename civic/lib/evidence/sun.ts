/**
 * Where the sun was, for a place and a moment. Shadows are hard to fake by accident, so this is a
 * good test of "this was taken there, then". The formulas are the Astronomical Almanac's short ones
 * for the sun, checked against PyEphem to a twentieth of a degree (tests/evidence.spec.ts). Nobody
 * can read a shadow that finely. Bent light is left out: it matters only at sunrise and sunset.
 */
const RAD = Math.PI / 180;
/** Days from 1970-01-01 to noon on 2000-01-01, which the formulas count from. */
const TO_2000 = 10_957.5;

export interface Sun {
  /** Degrees above the horizon; negative when it is down. */
  height: number;
  /** Compass direction in degrees: 0 north, 90 east. */
  direction: number;
}

export function sunAt(when: Date, lat: number, lon: number): Sun {
  const days = when.getTime() / 86_400_000 - TO_2000;
  const anomaly = RAD * (357.528 + 0.9856003 * days);
  const longitude = RAD * (280.46 + 0.9856474 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly));
  const tilt = RAD * (23.439 - 0.0000004 * days);
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude));
  const ascension = Math.atan2(Math.sin(longitude) * Math.cos(tilt), Math.cos(longitude));
  const hour = RAD * (280.46062 + 360.98564737 * days + lon) - ascension;
  const phi = RAD * lat;
  const height = Math.asin(Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hour));
  const fromSouth = Math.atan2(Math.sin(hour), Math.cos(hour) * Math.sin(phi) - Math.tan(declination) * Math.cos(phi));
  return { height: height / RAD, direction: (((fromSouth / RAD + 180) % 360) + 360) % 360 };
}

const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
export const compass = (degrees: number) => POINTS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];

const ALBERTA = "America/Edmonton";

/** How far a zone's clocks stood from UTC at one moment, in minutes. */
function zoneMinutes(at: number, zone: string): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at).map((p) => [p.type, Number(p.value)]));
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - at) / 60_000);
}

/**
 * The moment behind a clock reading, and how it was read. With no offset from the camera the time is
 * taken as Alberta's, using this computer's own list of when the clocks change.
 */
export function momentOf(clock: string, offset: string | null): { when: Date; minutes: number } | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?$/.exec(clock);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map((v) => Number(v ?? 0));
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  if (new Date(asUtc).getUTCDate() !== day || hour > 23 || minute > 59) return null; // 31 February
  const given = offset === null ? null : /^([+-])(\d\d):(\d\d)$/.exec(offset);
  let minutes: number;
  if (given) minutes = (given[1] === "-" ? -1 : 1) * (Number(given[2]) * 60 + Number(given[3]));
  else {
    // Twice, because the first guess can fall on the other side of a clock change.
    minutes = zoneMinutes(asUtc, ALBERTA);
    minutes = zoneMinutes(asUtc - minutes * 60_000, ALBERTA);
  }
  return { when: new Date(asUtc - minutes * 60_000), minutes };
}

/** What Alberta's clocks showed at a moment: "14:00". */
export const albertaClock = (when: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ALBERTA, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(when);

/** The day it was in Alberta at a moment: "2026-07-01". */
export const albertaDay = (when: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ALBERTA, year: "numeric", month: "2-digit", day: "2-digit" }).format(when);

/** Roughly: a box round the province, which takes in the edges of its neighbours. */
export const nearAlberta = (place: { lat: number; lon: number }) => place.lat > 48.9 && place.lat < 60.1 && place.lon > -120.1 && place.lon < -109.9;

export function offsetLabel(minutes: number): string {
  const size = Math.abs(minutes);
  return `UTC${minutes < 0 ? "−" : "+"}${Math.floor(size / 60)}${size % 60 ? `:${String(size % 60).padStart(2, "0")}` : ""}`;
}

/** "53.5338, -113.5065", the way a map copies it. */
export function readPlace(raw: string): { lat: number; lon: number } | null {
  const m = /^\s*\(?\s*([+-−]?\d{1,2}(?:\.\d+)?)\s*°?\s*[,; ]\s*([+-−]?\d{1,3}(?:\.\d+)?)\s*°?\s*\)?\s*$/.exec(raw);
  if (!m) return null;
  const [lat, lon] = [m[1], m[2]].map((v) => Number(v.replace("−", "-")));
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** What to look for in the picture. */
export function sunSentence(sun: Sun): string {
  const up = Math.round(sun.height);
  if (sun.height < -6) return "The sun was well down and it was dark. Daylight in the picture wouldn't fit this time and place.";
  // The edge of the sun still shows with its middle 0.8° down, because air bends its light.
  if (sun.height < -0.9) return "The sun was just below the horizon. There would be some light in the sky and no sharp shadows.";
  const away = compass(sun.direction + 180);
  if (up < 3) return `The sun was right on the horizon, in the ${compass(sun.direction)}. Shadows would be very long and point ${away}.`;
  const length = 2 / Math.tan(sun.height * RAD);
  return `The sun was ${up}° up, in the ${compass(sun.direction)}. Shadows would point ${away}, and a 2-metre post would throw one about ${length < 10 ? length.toFixed(1) : Math.round(length)} metres long on flat ground.`;
}
