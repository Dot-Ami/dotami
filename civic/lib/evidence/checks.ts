import type { FileDetails } from "./details.ts";
import { albertaClock, albertaDay, momentOf, offsetLabel } from "./sun.ts";

/**
 * What a file's own details do and don't tell you, in plain words. Every line is a fact about the
 * file or something to ask whoever took it. None of them says a picture is fake, or real.
 */
const EDITORS = /\b(?:photoshop|lightroom|gimp|snapseed|canva|picsart|facetune|affinity|pixelmator|premiere|final cut|capcut|davinci|imovie|inshot)\b/i;
const AI_TOOLS = /\b(?:midjourney|dall[-·]?e|stable diffusion|adobe firefly|imagen|sora|runway|flux)\b/i;
const SAYS_AI = "The file itself says AI made this picture, or part of it. Don't use it as evidence of something that happened.";

export function clockLabel(clock: string, offset: string | null): string {
  const [day, time] = clock.split("T");
  const moment = momentOf(clock, offset);
  const written = `${day} at ${time.slice(0, 5)}`;
  if (offset === null || !moment) return `${written} on the camera's own clock`;
  // Videos are dated in UTC, where an Alberta evening is already the next day. So Alberta's day comes first.
  return offset === "+00:00" ? `${albertaDay(moment.when)} at ${albertaClock(moment.when)} in Alberta (${written} UTC)` : `${written} ${offsetLabel(moment.minutes)}`;
}

export interface Said {
  when: string;
  where: string;
}

export function whatItSays(d: FileDetails, said: Said, addedAt: string): string[] {
  const lines: string[] = [];
  if (d.saysAi) lines.push(SAYS_AI);
  if (d.software && AI_TOOLS.test(d.software)) lines.push(`It was last saved by ${d.software}, which can make pictures up. Ask where it came from.`);
  else if (d.software && EDITORS.test(d.software)) lines.push(`It was last saved by ${d.software}, an editing program. That can mean a crop or a big change. Ask for the original.`);
  if (!d.readable) lines.push("This tool can't read the details inside this kind of file. That says nothing about whether it's real.");
  else if (!d.taken && !d.place && !d.camera && !d.saysAi) lines.push("This tool found no date, place or camera in it. Messaging apps and social sites take them out, so this is ordinary. It doesn't look everywhere, so there may still be some. Ask whoever took it for the original file.");
  if (d.taken) {
    const taken = momentOf(d.taken, d.offset);
    if (taken && taken.when.getTime() > Date.parse(addedAt) + 86_400_000) lines.push("Its date is later than the day you added it, so the camera's clock was wrong.");
    if (d.offset === "+00:00") lines.push("The file gives its time as UTC. Some cameras write their own local time there instead, so the Alberta time shown may be off by several hours.");
    // The person's own answer is read as Alberta time. A day's slack covers a camera set to another zone.
    const claimed = said.when ? momentOf(said.when, null) : null;
    if (taken && claimed && Math.abs(taken.when.getTime() - claimed.when.getTime()) > 86_400_000) lines.push(`You put ${said.when.slice(0, 10)}, but the file says ${d.offset === "+00:00" ? albertaDay(taken.when) : d.taken.slice(0, 10)}. A wrong clock or a copy made later would explain it. So would a wrong date.`);
  }
  if (d.credentials) lines.push("It carries signed Content Credentials, which can show how it was made and changed. A checker that reads them can tell you more.");
  return lines;
}

/** What to say about one kept file. A still is made here, so it has no camera details to miss: its video carries them. */
export const fileLines = (item: { details: FileDetails; from: unknown; said: Said; addedAt: string }): string[] => (item.from ? (item.details.saysAi ? [SAYS_AI] : []) : whatItSays(item.details, item.said, item.addedAt));

/** One line that stays one line: whoever sent the file chose its name and details, and must not be able to add a heading or a picture to the saved case file. */
const flat = (s: string) => s.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().replace(/[\\`[\]<]/g, "\\$&");

const megabytes = (bytes: number) => (bytes < 100_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

/** One file as lines of the saved case file. The picture itself stays out: a text file can't hold it, and the fingerprint ties the two together. */
export function evidenceLines(item: { name: string; size: number; sha256: string; addedAt: string; details: FileDetails; from: { name: string; sha256: string; second: number } | null; said: Said & { source: string; note: string } }): string[] {
  const { details: d, said } = item;
  return [
    `- File: ${flat(item.name)} (${megabytes(item.size)}), added ${item.addedAt.slice(0, 10)}`,
    `  - Fingerprint (SHA-256): ${item.sha256}`,
    ...(item.from ? [`  - A still from ${flat(item.from.name)}, ${item.from.second.toFixed(1)} seconds in. Fingerprint of the video: ${item.from.sha256}`] : []),
    ...(d.taken ? [`  - The file says it was made ${clockLabel(d.taken, d.offset)}`] : []),
    ...(d.place ? [`  - The file says it was made at ${d.place.lat}, ${d.place.lon}`] : []),
    ...(d.camera ? [`  - The file says it was made with ${flat(d.camera)}`] : []),
    ...(said.when ? [`  - Said to have been taken ${said.when.replace("T", " at ")}`] : []),
    ...(said.where ? [`  - Said to have been taken at ${flat(said.where)}`] : []),
    ...(said.source ? [`  - It came from: ${flat(said.source)}`] : []),
    ...(said.note ? [`  - What it shows: ${flat(said.note)}`] : []),
    ...fileLines(item).map((l) => `  - ${flat(l)}`),
  ];
}

export { megabytes };
