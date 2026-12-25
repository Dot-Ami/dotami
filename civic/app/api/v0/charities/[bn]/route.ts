import { records } from "@/lib/api/records";
import { charityToShare } from "@/lib/charities/queries";

export async function GET(_request: Request, { params }: { params: Promise<{ bn: string }> }) {
  return records(charityToShare((await params).bn));
}
