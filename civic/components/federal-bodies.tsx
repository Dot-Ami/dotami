import { formatDate } from "@/lib/dates";
import { listKey } from "@/lib/further/lists";
import type { FederalBody } from "@/lib/money/corporation-queries";
import { aboutBodies } from "@/lib/money/corporations";

/** With several of one name, most are what is left of old mergers, so only the first few are in plain view. */
const IN_VIEW = 2;

/** What the federal register says about the organisation or charity called `subject`. `sameNumber` is said beside a line joined by business number. */
export function FederalBodies({ list, subject, sameNumber }: { list: FederalBody[]; subject: string; sameNumber?: string }) {
  if (list.length === 0) return null;
  const lines = (some: FederalBody[]) => (
    <ul className="list-disc space-y-1 pl-5">
      {some.map((c) => (
        <li key={c.number}>
          {c.name.toUpperCase() !== subject.toUpperCase() && `${c.name}${c.secondName && listKey(c.name) !== listKey(subject) ? ` (also ${c.secondName})` : ""}: `}
          {c.kind}, number {c.number}
          {c.since && `, dated ${formatDate(c.since)}`}
          {c.city && `, address in ${[c.city, c.province].filter(Boolean).join(", ")}`}. Today: {c.says}.{c.filed !== null && ` Last yearly filing: ${c.filed}.`}
          {!c.byName && sameNumber && ` ${sameNumber}`} {c.dates} <a href={c.page}>Its official page</a>
        </li>
      ))}
    </ul>
  );
  const rest = list.slice(IN_VIEW);
  const about = aboutBodies(list);
  return (
    <div className="space-y-1">
      {lines(list.slice(0, IN_VIEW))}
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer">
            {rest.length} more{rest.every((c) => c.stands === false) && ", all closed, merged or moved"}
          </summary>
          {lines(rest)}
        </details>
      )}
      <p className="text-sm">{about.officialPage}</p>
      <p className="text-sm text-muted">{about.careful}</p>
    </div>
  );
}
