import { createHash } from "node:crypto";

import { tokens } from "./names.ts";

/**
 * Names that no rule catches, found by reading. They are kept as fingerprints, so this file doesn't
 * name the people it is there to leave out. To add one: fingerprint("THE NAME AS THE FILE PRINTS IT").
 */
export const fingerprint = (name: string): string => createHash("sha256").update(tokens(name).join(" ")).digest("hex").slice(0, 16);

/** Private people in the payment files, some written beside a company of theirs. */
export const PRIVATE_PEOPLE = new Set(["f2b00453d2d431a9", "c2562f464807d14c"]);
/** Two people listed by name in the terrorist regulation, among its groups. */
export const LISTED_PEOPLE = new Set(["1f7368e1cab53cbe", "b9adea9f26025977"]);
