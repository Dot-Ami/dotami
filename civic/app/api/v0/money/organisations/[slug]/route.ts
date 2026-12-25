import { records } from "@/lib/api/records";
import { organisation } from "@/lib/money/queries";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const found = organisation((await params).slug);
  if (!found) return records(null);
  // Whether a firm carries its owner's name is ours to act on, not a label to hand out.
  const { person_named: _, maybe_person: __, ...shown } = found;
  return records(shown);
}
