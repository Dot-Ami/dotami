import { records } from "@/lib/api/records";
import { searchOrganisations } from "@/lib/money/queries";

export function GET(request: Request) {
  return records(searchOrganisations((new URL(request.url).searchParams.get("q") ?? "").slice(0, 100)));
}
