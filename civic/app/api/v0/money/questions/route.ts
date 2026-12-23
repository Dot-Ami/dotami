import { records } from "@/lib/api/records";
import type { RuleId } from "@/lib/money/leads";
import { leads } from "@/lib/money/queries";
import { RULES } from "@/lib/money/rules";

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const rule = query.get("rule");
  if (rule && !Object.hasOwn(RULES, rule)) return records(null);
  return records(leads({ rule: (rule as RuleId | null) ?? undefined, buyer: query.get("department") ?? undefined }));
}
