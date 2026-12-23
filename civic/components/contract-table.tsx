import { formatDate } from "@/lib/dates";
import type { ContractRow } from "@/lib/money/queries";
import { REASONS, dollars } from "@/lib/money/rules";

/** The government's own rows, with their row numbers, so anyone can check us against the source. */
export function ContractTable({ rows }: { rows: ContractRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-3xl text-sm">
        <thead>
          <tr className="border-b border-line text-left">
            <th className="py-2 pr-3">Contract</th>
            <th className="py-2 pr-3">Department</th>
            <th className="py-2 pr-3">For</th>
            <th className="py-2 pr-3">Dates</th>
            <th className="py-2 pr-3">Why no competition, as the province gives it</th>
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="border-b border-line/60 align-top">
              <td className="py-1.5 pr-3">
                {c.number || "No number"}
                {c.amendment === 1 && <span className="block text-muted">Amendment: the amount added</span>}
                {c.amendment === 2 && <span className="block text-muted">Numbered as a follow-on</span>}
                <span className="block text-muted">Row {c.row.toLocaleString("en-CA")}</span>
              </td>
              <td className="py-1.5 pr-3">{c.buyer}</td>
              <td className="py-1.5 pr-3">{c.services ?? "Not shown"}</td>
              <td className="py-1.5 pr-3">
                {formatDate(c.start)} to {formatDate(c.end)}
              </td>
              <td className="py-1.5 pr-3">
                {REASONS[c.reason] ?? "Not given"} ({c.reason || "blank"})
              </td>
              <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{dollars(c.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
