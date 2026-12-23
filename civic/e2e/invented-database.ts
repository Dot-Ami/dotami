import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

import { build } from "../pipeline/build.ts";
import { writeInventedRecords } from "../tests/helpers/invented-records.ts";

/** Builds the browser tests' database from invented records, before their server starts. */
const out = process.env.CIVIC_DB;
if (!out || !out.includes("invented")) throw new Error("Set CIVIC_DB to the invented database's path.");
rmSync(path.dirname(out), { recursive: true, force: true });
mkdirSync(path.dirname(out), { recursive: true });
writeInventedRecords(path.join(path.dirname(out), "raw"));
await build({ raw: path.join(path.dirname(out), "raw"), out, today: "2026-12-23" });
