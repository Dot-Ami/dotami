import { officeRecords } from "@/lib/api/records";
import { findOffices } from "@/lib/roles/queries";

/** Public offices held under a name. The name is compared with our list and forgotten. */
export function GET(request: Request) {
  return officeRecords(findOffices(new URL(request.url).searchParams.get("name") ?? ""));
}
