import { formatDate } from "@/lib/dates";
import type { Office } from "@/lib/roles/queries";
import { when } from "@/lib/roles/words";

/** One office as its source gives it, with the link to check it. */
export function OfficeLine({ office }: { office: Office }) {
  return (
    <>
      <strong>{office.office}</strong>, {office.body}
      {office.place && ` (${office.place})`}
      <span className="block text-sm">{when(office)}</span>
      <span className="block text-sm text-muted">
        <a href={office.source.url}>Official page</a> · {office.source.publisher}, read {formatDate(office.source.readOn)}
      </span>
    </>
  );
}
