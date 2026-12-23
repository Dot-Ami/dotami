import type { Citation } from "@/lib/money/rules";
import { formatDate } from "@/lib/dates";

/** Where a statement comes from, and whether we read the page or only saw it quoted in a search. */
export function Cites({ items }: { items: Citation[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted">{items.length === 1 ? "Source" : `${items.length} sources`}</summary>
      <ul className="mt-1 space-y-2">
        {items.map((c) => (
          <li key={c.url + c.title}>
            <a href={c.url}>{c.title}</a>
            {c.quote && <blockquote className="mt-0.5 border-l-2 border-doc pl-2">&ldquo;{c.quote}&rdquo;</blockquote>}
            <span className="text-muted">{c.seen === "page" ? `Read ${formatDate(c.on)}.` : `Seen in search results only, ${formatDate(c.on)}. Open it before relying on it.`}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
