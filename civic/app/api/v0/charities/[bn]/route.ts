import { records } from "@/lib/api/records";
import { charity } from "@/lib/charities/queries";
import { SAID_SO } from "@/lib/charities/words";

export async function GET(_request: Request, { params }: { params: Promise<{ bn: string }> }) {
  const found = charity((await params).bn);
  return records(found && { ...found, about: SAID_SO });
}
