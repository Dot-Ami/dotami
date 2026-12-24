import { records } from "@/lib/api/records";
import { paidByDepartment, paidParts, paidYears, topSuppliers } from "@/lib/money/queries";

/** What departments paid suppliers in a fiscal year. Without `year`, the last finished one, as on the page. */
export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const years = paidYears();
  const year = query.has("year") ? Number(query.get("year")) : (years[1] ?? years[0]);
  const department = query.get("department") ?? undefined;
  if (!years.includes(year)) return records(null);
  const departments = paidByDepartment(year);
  if (department && !departments.some((d) => d.buyer === department)) return records(null);
  return records({
    year,
    soFar: year === years[0],
    department: department ?? null,
    cents: paidParts(year, department),
    departments: department ? undefined : departments,
    // Firms that carry a person's name are left unnamed here, as on the page.
    suppliers: topSuppliers({ year, buyer: department, limit: 50 }).map(({ person_named: _, ...supplier }) => supplier),
  });
}
