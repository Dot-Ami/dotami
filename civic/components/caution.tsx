import type { KnownIssue } from "@/lib/money/known-issues";

/** A fault in the government's own file, said beside the number it spoils. */
export function Caution({ issues, children }: { issues: KnownIssue[]; children?: React.ReactNode }) {
  if (issues.length === 0) return null;
  return (
    <div role="note" data-testid="caution" className="rounded border border-open bg-open-bg px-4 py-2 text-sm">
      <strong className="text-open">Don&rsquo;t rely on this one</strong>
      {issues.map((k) => (
        <p key={`${k.ministry}-${k.year}`}>
          {k.text} {children}
        </p>
      ))}
    </div>
  );
}
