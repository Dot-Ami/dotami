import { records } from "@/lib/api/records";
import { lead } from "@/lib/money/queries";
import { RULES } from "@/lib/money/rules";

// The rule, with its ordinary reasons, always travels with the question.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const found = lead((await params).id);
  return records(found && { ...found, about: RULES[found.rule] });
}
