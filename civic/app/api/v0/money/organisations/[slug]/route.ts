import { records } from "@/lib/api/records";
import { organisation } from "@/lib/money/queries";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return records(organisation((await params).slug));
}
