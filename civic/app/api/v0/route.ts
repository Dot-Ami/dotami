import { ok } from "@/lib/api/envelope";

// The index: what this read-only API offers. The real-record operations share their names and queries
// with the MCP tools in mcp/records.ts.
export function GET() {
  return ok({
    readOnly: true,
    operations: [
      { name: "search_issues", method: "GET", path: "/api/v0/issues?q={text}&jurisdiction={id}" },
      { name: "get_issue", method: "GET", path: "/api/v0/issues/{issueId}" },
      { name: "get_claim_evidence", method: "GET", path: "/api/v0/claims/{claimId}" },
      { name: "get_decision_timeline", method: "GET", path: "/api/v0/issues/{issueId}/timeline" },
      { name: "get_action_options", method: "GET", path: "/api/v0/issues/{issueId}/actions" },
      { name: "get_source", method: "GET", path: "/api/v0/sources/{sourceId}" },
    ],
    realRecords: [
      { name: "search_organisations", method: "GET", path: "/api/v0/money/search?q={text}" },
      { name: "get_organisation", method: "GET", path: "/api/v0/money/organisations/{slug}" },
      { name: "compare_organisations", method: "GET", path: "/api/v0/money/between?of={slug},{slug}" },
      { name: "get_supplier_payments", method: "GET", path: "/api/v0/money/paid?year={first year}&department={name}" },
      { name: "search_charities", method: "GET", path: "/api/v0/charities/search?q={text or charity number}" },
      { name: "get_charity", method: "GET", path: "/api/v0/charities/{charity number}" },
      { name: "list_questions", method: "GET", path: "/api/v0/money/questions?rule={id}&department={name}" },
      { name: "get_question", method: "GET", path: "/api/v0/money/questions/{id}" },
      { name: "find_public_office", method: "GET", path: "/api/v0/offices?name={first and last name}" },
      { name: "who_was_minister", method: "GET", path: "/api/v0/minister?department={name}&day={YYYY-MM-DD}" },
      { name: "list_ways_to_have_a_say", method: "GET", path: "/api/v0/say" },
    ],
    notes: [
      "`operations` serve the invented worked example. `realRecords` serve government records and are labelled so.",
      "No operation sends, files, publishes or contacts anything.",
      "Deadline states are computed against demoClock, not the real date.",
      "Quotations are the source passages' own text; follow sourceId and passage id to the source.",
    ],
  });
}
