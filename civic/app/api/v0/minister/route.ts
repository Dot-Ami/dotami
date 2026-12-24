import { officeRecords } from "@/lib/api/records";
import { ministerOn } from "@/lib/roles/queries";

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  return officeRecords(ministerOn(query.get("department") ?? "", query.get("day") ?? ""));
}
