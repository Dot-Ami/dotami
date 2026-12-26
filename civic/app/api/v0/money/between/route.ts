import { records } from "@/lib/api/records";
import { between } from "@/lib/money/between";

export function GET(request: Request) {
  const asked = (new URL(request.url).searchParams.get("of") ?? "").slice(0, 1500).split(",").filter(Boolean);
  return records(asked.length < 2 ? null : between(asked));
}
