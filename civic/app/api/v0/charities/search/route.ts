import { records } from "@/lib/api/records";
import { searchCharities } from "@/lib/charities/queries";
import { searchNonprofits } from "@/lib/money/queries";

export function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 100);
  return records({ charities: searchCharities(q), nonprofits: searchNonprofits(q) });
}
