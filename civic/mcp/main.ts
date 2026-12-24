import path from "node:path";

import { serveStdio } from "@modelcontextprotocol/server/stdio";

/**
 * Starts one of the two servers, for a program such as Claude to talk to over standard input and output:
 *
 *   node --no-warnings mcp/main.ts records    this computer's records; never goes online
 *   node --no-warnings mcp/main.ts outside    asks a fixed list of public sites about organisations
 *
 * Nothing but the protocol may be printed to standard output.
 */
// The records sit beside this file, whatever folder it was started from. Set before they are first opened.
process.env.CIVIC_DB ??= path.join(import.meta.dirname, "..", "data", "alberta.db");
const which = process.argv[2];
if (which === "records") {
  const { recordsServer } = await import("./records.ts");
  serveStdio(recordsServer, { onerror: (error) => console.error("civic-trace-records:", error.name) });
} else if (which === "outside") {
  const [{ outsideServer }, { politeAsk }] = await Promise.all([import("./outside.ts"), import("./polite.ts")]);
  serveStdio(outsideServer(politeAsk()), { onerror: (error) => console.error("civic-trace-outside:", error.name) });
} else {
  console.error("Say which server to start: records or outside");
  process.exit(1);
}
