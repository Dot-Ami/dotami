import { formatDate } from "@/lib/dates";
import type { ContractRow } from "@/lib/money/queries";
import { REASONS, dollars } from "@/lib/money/rules";

/** The government's own rows, with their row numbers, so anyone can check us against the source. `suppliers` names who each went to, for a list that isn't about one supplier. */
export function ContractTable({ rows, suppliers = false }: { rows: ContractRow[]; suppliers?: boolean }) {
  return (
    <div className="sm:overflow-x-auto">
      <table className="w-full text-sm max-sm:block sm:min-w-3xl">
        <thead className="max-sm:sr-only">
          <tr className="border-b border-line text-left">
            <th className="py-2 pr-3">Contract</th>
            <th className="py-2 pr-3">Department</th>
            <th className="py-2 pr-3">For</th>
            <th className="py-2 pr-3">Dates</th>
            <th className="py-2 pr-3">Why no competition, as the province gives it</th>
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {rows.map((c) => (
            <tr key={c.id} className="border-b border-line/60 align-top max-sm:flex max-sm:flex-col max-sm:py-2">
              <td className="py-1.5 pr-3 max-sm:order-3 max-sm:py-0.5">
                {c.number || "No number"}
                {c.amendment === 1 && <span className="block text-muted">Amendment: the amount added</span>}
                {c.amendment === 2 && <span className="block text-muted">Numbered as a follow-on</span>}
                {c.repeat === 1 && <span className="block text-open">May be listed twice, so we didn&rsquo;t add it up</span>}
                <span className="block text-muted">Row {c.row.toLocaleString("en-CA")}</span>
              </td>
              <td className="py-1.5 pr-3 max-sm:order-4 max-sm:py-0.5">{c.buyer}</td>
              <td className="py-1.5 pr-3 max-sm:order-2 max-sm:py-0.5">
                {suppliers && <span className="block font-semibold">{c.vendor ?? "A small firm that carries a person’s name (not shown)"}</span>}
                {c.services ?? "Not shown"}
              </td>
              <td className="py-1.5 pr-3 max-sm:order-1 max-sm:py-0.5">
                {formatDate(c.start)} to {formatDate(c.end)}
              </td>
              <td className="py-1.5 pr-3 max-sm:order-5 max-sm:py-0.5">
                {REASONS[c.reason] ?? "Not given"} ({c.reason || "blank"})
              </td>
              <td className="whitespace-nowrap py-1.5 text-right tabular-nums max-sm:order-first max-sm:py-0.5 max-sm:text-left max-sm:font-semibold">{dollars(c.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
