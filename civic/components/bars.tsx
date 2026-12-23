/**
 * A bar chart that is a table underneath: every bar has its label and value in words, so it reads
 * the same with a screen reader, in print and in black and white.
 */
export interface Bar {
  label: string;
  value: number;
  shown: string;
  href?: string;
  /** The part of `value` drawn hatched: money whose recipient the government's file doesn't name. */
  gap?: number;
  /** The one bar being pointed at. Say in the caption what it is. */
  strong?: boolean;
}

export function Bars({ caption, bars, unit }: { caption: string; bars: Bar[]; unit: string }) {
  const most = Math.max(1, ...bars.map((b) => Math.abs(b.value)));
  const width = (value: number) => `${(Math.max(0, value) / most) * 100}%`;
  return (
    <table className="w-full border-collapse text-sm">
      <caption className="mb-2 text-left text-muted">
        {caption}
        {bars.some((b) => b.gap) && (
          <span className="mt-1 flex items-center gap-2">
            <span aria-hidden="true" className="bars-gap inline-block h-3 w-6 shrink-0" /> Hatched: the government&rsquo;s file doesn&rsquo;t say who was paid.
          </span>
        )}
      </caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Name</th>
          <th scope="col">{unit}</th>
        </tr>
      </thead>
      <tbody>
        {bars.map((b, i) => (
          <tr key={`${b.label}-${i}`} className="border-b border-line/60">
            <th scope="row" className="w-2/5 py-1.5 pr-3 text-left align-middle font-normal sm:w-1/3">
              {b.href ? <a href={b.href}>{b.label}</a> : b.label}
            </th>
            <td className="py-1.5">
              <div className="flex items-center gap-2" title={`${b.label}: ${b.shown}`}>
                <div aria-hidden="true" className="flex h-3 min-w-0 flex-1 gap-0.5">
                  <div className={`${b.strong ? "bg-bar-strong" : "bg-bar"} rounded-r`} style={{ width: width(b.value - (b.gap ?? 0)) }} />
                  {b.gap ? <div className="bars-gap rounded-r" style={{ width: width(b.gap) }} /> : null}
                </div>
                <span className="w-28 shrink-0 text-right tabular-nums">{b.shown}</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
